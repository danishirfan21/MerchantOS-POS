using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace MerchantOS.Business;

public sealed record Operator(Guid Id,string Username,string Role,bool MfaVerified);
public sealed class PosGateway(IConfiguration config, IHostEnvironment env)
{
    public static readonly string[] CookieNames = ["MerchantOS.Pos.Session","MerchantOS.Pos.Csrf","MerchantOS.Pos.Challenge"];
    public static Uri TrustedUri(string value, bool development)
    {
        var uri = new Uri(value,UriKind.Absolute);
        if(uri.UserInfo.Length!=0 || uri.Query.Length!=0 || uri.Fragment.Length!=0 ||
           (uri.Scheme!="https" && !(development && uri.Scheme=="http" && uri.IsLoopback)))
            throw new InvalidOperationException("Service endpoints require HTTPS or development loopback HTTP.");
        return uri;
    }
    public Uri Base => TrustedUri(config["Pos:Url"] ?? "https://localhost:5081/",env.IsDevelopment());
    public static HttpClient NewClient() => new(new HttpClientHandler { UseCookies=false, AllowAutoRedirect=false })
       { Timeout=TimeSpan.FromSeconds(12), MaxResponseContentBufferSize=512*1024 };
    public static string Cookies(HttpContext ctx) => string.Join("; ",CookieNames
       .Where(n=>ctx.Request.Cookies.ContainsKey(n)).Select(n=>n+"="+ctx.Request.Cookies[n]));
    public async Task<HttpResponseMessage> Send(string path,string cookies,CancellationToken ct,HttpMethod? method=null,HttpContent? body=null,string? csrf=null,string? correlation=null)
    {
        using var client=NewClient();
        using var req=new HttpRequestMessage(method??HttpMethod.Get,new Uri(Base,path));
        req.Content=body;
        if(cookies.Length>0)req.Headers.TryAddWithoutValidation("Cookie",cookies);
        if(csrf is not null)req.Headers.TryAddWithoutValidation("X-CSRF-TOKEN",csrf);
        if(Guid.TryParse(correlation,out var id))req.Headers.TryAddWithoutValidation("X-Correlation-ID",id.ToString());
        return await client.SendAsync(req,HttpCompletionOption.ResponseContentRead,ct);
    }
    public async Task<Operator?> Verify(string cookies,CancellationToken ct)
    {
        if(!cookies.Contains("MerchantOS.Pos.Session=",StringComparison.Ordinal))return null;
        using var response=await Send("/api/auth/me",cookies,ct);
        if(!response.IsSuccessStatusCode)return null;
        var user=await response.Content.ReadFromJsonAsync<Operator>(cancellationToken:ct);
        return user is { Role:"Administrator", MfaVerified:true } ? user : null;
    }
}
public static class Boundary
{
    public static void UseBoundary(this WebApplication app)
    {
        app.Use(async (ctx,next)=>{
            ctx.Response.Headers.CacheControl="no-store";
            ctx.Response.Headers["X-Content-Type-Options"]="nosniff";
            var ip=ctx.Connection.RemoteIpAddress;
            var local=app.Environment.IsDevelopment() && ip is not null && IPAddress.IsLoopback(ip)
                && Uri.TryCreate("http://"+ctx.Request.Host,UriKind.Absolute,out var host) && host.IsLoopback;
            if(!ctx.Request.IsHttps&&!local){ctx.Response.StatusCode=400;return;}
            await next();
        });
    }
}
