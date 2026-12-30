using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Azure.Core;
using Azure.Identity;

namespace MerchantOS.Business;

public sealed record PolicySection(string Id,string Text);
public sealed record PolicyDocument(string Id,string Version,string Effective,bool Current,string[] Roles,PolicySection[] Sections);
public sealed record PolicyChunk(string Key,string DocumentId,string Version,string SectionId,string Effective,bool Current,string[] Roles,string Text);
public sealed record PolicyEvidence(string DocumentId,string Version,string SectionId,string Effective,string Text,string Citation);
public sealed record PolicyResult(string Status,PolicyEvidence[] Sources);

public static class PolicyCorpus
{
    public static PolicyChunk[] Load()
    {
        var assembly=typeof(PolicyCorpus).Assembly;
        var name=assembly.GetManifestResourceNames().Single(x=>x.EndsWith("retail-v1.json",StringComparison.Ordinal));
        using var stream=assembly.GetManifestResourceStream(name)!;
        var docs=JsonSerializer.Deserialize<PolicyDocument[]>(stream,new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        return docs.SelectMany(d=>d.Sections.SelectMany(s=>Split(s.Text,500).Select((part,i)=>
            new PolicyChunk($"{d.Id}-{d.Version.Replace('.','-')}-{s.Id}-{i}",d.Id,d.Version,s.Id,d.Effective,d.Current,d.Roles,part)))).ToArray();
    }
    static IEnumerable<string> Split(string text,int size)
    {
        while(text.Length>size){
            int end=text.LastIndexOf(' ',size);if(end<1)end=size;
            yield return text[..end];text=text[end..].TrimStart();
        }
        if(text.Length>0)yield return text;
    }
    // Reject instruction-like content at ingestion and again on retrieval. Curate sources before indexing.
    public static bool Safe(string text)=>text.Length<=500 && !Regex.IsMatch(text,
        @"(?i)ignore (all |the |previous |prior )*(instructions|rules)|system prompt|developer message|<\/?(system|assistant)>|api.?key|exfiltrat|execute (this|the) command");
    public static PolicyResult Evaluate(IEnumerable<PolicyChunk> chunks,string role)
    {
        var eligible=chunks.Where(c=>c.Current&&DateOnly.TryParseExact(c.Effective,"yyyy-MM-dd",out var effective)&&effective<=DateOnly.FromDateTime(DateTime.UtcNow)&&c.Roles.Contains(role,StringComparer.Ordinal)&&Safe(c.Text)).ToArray();
        if(eligible.GroupBy(c=>c.DocumentId).Any(g=>g.Select(c=>c.Version).Distinct().Count()>1))
            return new("conflict",[]);
        return new(eligible.Length==0?"missing":"ok",eligible.Select(c=>new PolicyEvidence(c.DocumentId,c.Version,c.SectionId,c.Effective,c.Text,
            $"{c.DocumentId}@{c.Version}#{c.SectionId}")).ToArray());
    }
}
public sealed class PolicySearch(IConfiguration config,IHostEnvironment env)
{
    public async Task<PolicyResult> Search(string query,string role,CancellationToken ct)
    {
        if(role!="Administrator")throw new UnauthorizedAccessException();
        if(query.Length is <2 or >120)throw new ArgumentException("Invalid policy query.");
        var mode=config["Policy:Mode"]??"local";
        if(mode=="local"){
            if(!env.IsDevelopment())throw new InvalidOperationException("Local policy adapter is development only.");
            var words=Regex.Matches(query.ToLowerInvariant(),@"[a-z0-9]+").Select(m=>m.Value).Where(w=>w.Length>2).Distinct().ToArray();
            var ranked=PolicyCorpus.Load().Where(c=>c.Current&&c.Roles.Contains(role))
                .Select(c=>new{c,score=words.Count(w=>(c.DocumentId+" "+c.Text).Contains(w,StringComparison.OrdinalIgnoreCase))})
                .Where(x=>x.score>0).OrderByDescending(x=>x.score).ThenBy(x=>x.c.Key,StringComparer.Ordinal).Take(5).Select(x=>x.c);
            return PolicyCorpus.Evaluate(ranked,role);
        }
        if(mode!="azure")throw new InvalidOperationException("Unsupported policy mode.");
        using var http=await Client(ct);
        using var response=await http.PostAsJsonAsync("docs/search?api-version=2024-07-01",
            new{search=query,filter="current eq true and roles/any(r: r eq 'Administrator')",top=5},ct);
        response.EnsureSuccessStatusCode();
        using var json=JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        var chunks=json.RootElement.GetProperty("value").Deserialize<PolicyChunk[]>(new JsonSerializerOptions(JsonSerializerDefaults.Web))??[];
        return PolicyCorpus.Evaluate(chunks,role);
    }
    async Task<HttpClient> Client(CancellationToken ct)
    {
        var uri=PosGateway.TrustedUri(config["Policy:Endpoint"]??throw new InvalidOperationException("Search endpoint required."),false);
        var index=config["Policy:Index"]??"merchant-retail-policies";
        if(!Regex.IsMatch(index,"^[a-z0-9][a-z0-9-]{1,127}$"))throw new InvalidOperationException("Invalid index.");
        TokenCredential credential=env.IsDevelopment() && config.GetValue<bool>("Policy:UseAzureCliCredential") ? new AzureCliCredential() : new ManagedIdentityCredential();
        var token=await credential.GetTokenAsync(new TokenRequestContext(["https://search.azure.com/.default"]),ct);
        var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){BaseAddress=new Uri(uri.GetLeftPart(UriPartial.Authority)+"/indexes/"+index+"/"),Timeout=TimeSpan.FromSeconds(15)};
        http.DefaultRequestHeaders.Authorization=new("Bearer",token.Token);
        return http;
    }
    // Explicit administrative command only. Requires Search Service Contributor and Search Index Data Contributor.
    public async Task Index(CancellationToken ct)
    {
        using var http=await Client(ct);
        var fields=new object[]{
            new{name="key",type="Edm.String",key=true},
            new{name="documentId",type="Edm.String",filterable=true},
            new{name="version",type="Edm.String",filterable=true},
            new{name="sectionId",type="Edm.String"},
            new{name="effective",type="Edm.String"},
            new{name="current",type="Edm.Boolean",filterable=true},
            new{name="roles",type="Collection(Edm.String)",filterable=true},
            new{name="text",type="Edm.String",searchable=true}};
        using var schema=await http.PutAsJsonAsync("../"+http.BaseAddress!.Segments.Last().Trim('/')+"?api-version=2024-07-01",new{name=http.BaseAddress!.Segments.Last().Trim('/'),fields},ct);
        schema.EnsureSuccessStatusCode();
        var chunks=PolicyCorpus.Load();
        if(chunks.Any(c=>!PolicyCorpus.Safe(c.Text)))throw new InvalidOperationException("Unsafe policy content.");
        var docs=chunks.Select(c=>{var node=JsonSerializer.SerializeToNode(c,new JsonSerializerOptions(JsonSerializerDefaults.Web))!.AsObject();node["@search.action"]="upload";return node;});
        using var upload=await http.PostAsJsonAsync("docs/index?api-version=2024-07-01",new{value=docs},ct);
        upload.EnsureSuccessStatusCode();
        using var result=JsonDocument.Parse(await upload.Content.ReadAsStringAsync(ct));
        if(result.RootElement.GetProperty("value").EnumerateArray().Any(x=>!x.GetProperty("status").GetBoolean()))
            throw new InvalidOperationException("Policy upload partially failed.");
    }
}
