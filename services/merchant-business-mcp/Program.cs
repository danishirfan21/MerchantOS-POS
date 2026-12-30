using MerchantOS.Business;
var builder=WebApplication.CreateBuilder(args.Where(a=>a!="--index-policies").ToArray());
builder.Logging.ClearProviders();
builder.Logging.AddConsole();
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics",LogLevel.Warning);
builder.Logging.AddFilter("ModelContextProtocol",LogLevel.Critical);
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<PosGateway>();
builder.Services.AddSingleton<PolicySearch>();
builder.Services.AddMcpServer().WithHttpTransport(o=>o.Stateless=true).WithTools<BusinessTools>();
var app=builder.Build();
if(args.Contains("--index-policies")){
    await app.Services.GetRequiredService<PolicySearch>().Index(CancellationToken.None);return;
}
app.UseExceptionHandler(handler=>handler.Run(async ctx=>{ctx.Response.StatusCode=503;await ctx.Response.WriteAsJsonAsync(new{message="Service unavailable."});}));
app.UseBoundary();
app.Use(async (ctx,next)=>{
    if(ctx.Request.Path=="/mcp"){
        try {
            var pos=ctx.RequestServices.GetRequiredService<PosGateway>();
            if(await pos.Verify(PosGateway.Cookies(ctx),ctx.RequestAborted) is null){ctx.Response.StatusCode=401;return;}
        } catch(HttpRequestException){ctx.Response.StatusCode=503;return;}
    }
    await next();
});
app.MapGet("/health/live",()=>Results.Ok(new{status="alive"}));
app.MapGet("/health/ready",()=>Results.Ok(new{status="configured"}));
app.MapMcp("/mcp");
app.Run();
