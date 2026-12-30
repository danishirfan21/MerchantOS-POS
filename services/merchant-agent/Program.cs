using OpenTelemetry.Trace;
using OpenTelemetry.Metrics;
using Azure.Monitor.OpenTelemetry.Exporter;
using Microsoft.AspNetCore.DataProtection;
using System.Net.Http.Json;
using MerchantOS.Business;
using MerchantOS.Agent;
using Microsoft.AspNetCore.Antiforgery;

var builder=WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o=>o.Limits.MaxRequestBodySize=4096);
builder.Logging.ClearProviders();
builder.Logging.AddConsole();
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics",LogLevel.Warning);
builder.Logging.AddFilter("ModelContextProtocol",LogLevel.Critical);
if(builder.Environment.IsDevelopment())
    builder.Services.AddDataProtection().UseEphemeralDataProtectionProvider();
else
    throw new InvalidOperationException("Non-development hosting requires a reviewed durable key and identity design.");
if(!string.IsNullOrWhiteSpace(builder.Configuration["APPLICATIONINSIGHTS_CONNECTION_STRING"])){
    builder.Services.AddOpenTelemetry().WithTracing(t=>t.AddSource("MerchantOS.Agents").AddAzureMonitorTraceExporter())
        .WithMetrics(m=>m.AddMeter("MerchantOS.Agents").AddAzureMonitorMetricExporter());
}
builder.Services.AddSingleton<PosGateway>();
builder.Services.AddSingleton<Orchestrator>();
builder.Services.AddSingleton<ActivityStore>();
builder.Services.AddAntiforgery(o=>{
    o.HeaderName="X-Agent-CSRF";
    o.Cookie.Name="MerchantOS.Agent.Csrf";
    o.Cookie.HttpOnly=true;
    o.Cookie.SameSite=SameSiteMode.Strict;
    o.Cookie.SecurePolicy=builder.Environment.IsDevelopment()?CookieSecurePolicy.SameAsRequest:CookieSecurePolicy.Always;
});
var app=builder.Build();
app.UseExceptionHandler(handler=>handler.Run(async ctx=>{ctx.Response.StatusCode=503;await ctx.Response.WriteAsJsonAsync(new{message="Service unavailable."});}));
app.UseBoundary();
app.MapGet("/health/live",()=>Results.Ok(new{status="alive"}));
app.MapGet("/health/ready",(IConfiguration config)=>Results.Ok(new{status="configured",mode=config["Agent:Mode"]??"deterministic"}));
app.MapGet("/api/agent/session",async(HttpContext ctx,PosGateway pos,CancellationToken ct)=>{
    try {var user=await pos.Verify(PosGateway.Cookies(ctx),ct);return user is null?Results.Unauthorized():Results.Ok(user);}
    catch(HttpRequestException){return Results.StatusCode(503);}
});
app.MapGet("/api/agent/csrf",async(HttpContext ctx,PosGateway pos,IAntiforgery anti,CancellationToken ct)=>{
    try {if(await pos.Verify(PosGateway.Cookies(ctx),ct) is null)return Results.Unauthorized();
        return Results.Ok(new{token=anti.GetAndStoreTokens(ctx).RequestToken});}
    catch(HttpRequestException){return Results.StatusCode(503);}
});
app.MapPost("/api/agent/ask",async(HttpContext ctx,PosGateway pos,Orchestrator agent,IAntiforgery anti,CancellationToken ct)=>{
    try {
        var cookies=PosGateway.Cookies(ctx);
        var user=await pos.Verify(cookies,ct);
        if(user is null)return Results.Unauthorized();
        await anti.ValidateRequestAsync(ctx);
        if(ctx.Request.ContentLength is >4096)return Results.StatusCode(413);
        var input=await ctx.Request.ReadFromJsonAsync<AskRequest>(cancellationToken:ct);
        if(input?.Question is null||input.Question.Length is <1 or >1000)return Results.BadRequest();
        var correlation=Guid.NewGuid().ToString();
        var result=await agent.Run(input,cookies,correlation,user.Id,ct);
        if(await pos.Verify(cookies,ct) is null)return Results.Unauthorized();
        return Results.Ok(result);
    } catch(AntiforgeryValidationException){return Results.BadRequest(new{message="Invalid request token."});}
      catch(System.Text.Json.JsonException){return Results.BadRequest();}
      catch(OperationCanceledException)when(!ct.IsCancellationRequested){return Results.StatusCode(504);}
      catch(Exception ex)when(ex is HttpRequestException or InvalidOperationException or System.Text.Json.JsonException){
        ctx.RequestServices.GetRequiredService<ILogger<Orchestrator>>().LogWarning("Agent request failed with {ErrorType} {Category}",ex.GetType().Name,ex.Message.StartsWith("Business tool failed:",StringComparison.Ordinal)?ex.Message:"internal");
        return Results.Problem("Business evidence or model service is unavailable.",statusCode:503);
      }
});
app.MapPost("/api/agent/stream",async(HttpContext ctx,PosGateway pos,Orchestrator agent,IAntiforgery anti,CancellationToken ct)=>{
    var cookies=PosGateway.Cookies(ctx);
    Operator? user;
    AskRequest? input;
    try {
        user=await pos.Verify(cookies,ct);
        if(user is null){ctx.Response.StatusCode=401;return;}
        await anti.ValidateRequestAsync(ctx);
        if(ctx.Request.ContentLength is >4096){ctx.Response.StatusCode=413;return;}
        input=await ctx.Request.ReadFromJsonAsync<AskRequest>(cancellationToken:ct);
        if(input?.Question is null||input.Question.Length is <1 or >1000){ctx.Response.StatusCode=400;return;}
    } catch(Exception ex)when(ex is AntiforgeryValidationException or System.Text.Json.JsonException or HttpRequestException){
        ctx.Response.StatusCode=400;return;
    }
    ctx.Response.ContentType="text/event-stream";
    async Task Emit(string type,object data){
        var json=System.Text.Json.JsonSerializer.Serialize(data,new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));
        await ctx.Response.WriteAsync("event: "+type+"\ndata: "+json+"\n\n",ct);
        await ctx.Response.Body.FlushAsync(ct);
    }
    try {
        await Emit("status",new{stage="retrieving"});
        var result=await agent.Run(input,cookies,Guid.NewGuid().ToString(),user.Id,ct,
            async text=>{
                if(await pos.Verify(cookies,ct) is null)throw new UnauthorizedAccessException();
                await Emit("draft",new{text});});
        if(await pos.Verify(cookies,ct) is null){await Emit("failure",new{message="Session expired."});return;}
        await Emit("result",result);
    }catch(OperationCanceledException)when(ct.IsCancellationRequested){}
     catch(Exception)when(!ct.IsCancellationRequested){await Emit("failure",new{message="Analysis unavailable. Retry."});}
});app.MapGet("/api/agent/activity",async(HttpContext ctx,PosGateway pos,ActivityStore store,CancellationToken ct)=>{
    try {var user=await pos.Verify(PosGateway.Cookies(ctx),ct);
        return user is null?Results.Unauthorized():Results.Ok(store.Read(user.Id));}
    catch(HttpRequestException){return Results.StatusCode(503);}
});
// Authentication relay is restricted to the existing POS identity endpoints. POS validates CSRF.
string[] paths=["csrf","login","me","logout","mfa/enrollment","mfa/complete","mfa/cancel"];
app.MapMethods("/api/agent-auth/{**path}",["GET","POST"],async(string path,HttpContext ctx,PosGateway pos,CancellationToken ct)=>{
    if(!paths.Contains(path,StringComparer.Ordinal) ||
       (ctx.Request.Method=="GET" && path is not ("csrf" or "me")) ||
       (ctx.Request.Method=="POST" && path is "csrf" or "me"))return Results.NotFound();
    if(ctx.Request.ContentLength is >4096)return Results.StatusCode(413);
    try {
        HttpContent? body=null;
        if(ctx.Request.Method=="POST"){
            using var reader=new StreamReader(ctx.Request.Body);
            var buffer=new char[4097];int count=await reader.ReadBlockAsync(buffer.AsMemory(),ct);
            if(count>4096)return Results.StatusCode(413);
            body=new StringContent(new string(buffer,0,count),System.Text.Encoding.UTF8,"application/json");
        }
        using var response=await pos.Send("/api/auth/"+path,PosGateway.Cookies(ctx),ct,
            new HttpMethod(ctx.Request.Method),body,ctx.Request.Headers["X-CSRF-TOKEN"].FirstOrDefault());
        if(response.Headers.TryGetValues("Set-Cookie",out var cookies))
            foreach(var cookie in cookies)ctx.Response.Headers.Append("Set-Cookie",cookie);
        var content=await response.Content.ReadAsStringAsync(ct);
        return Results.Text(content,"application/json",statusCode:(int)response.StatusCode);
    }catch(HttpRequestException){return Results.StatusCode(503);}
});
app.Run();
