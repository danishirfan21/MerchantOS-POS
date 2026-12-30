using Microsoft.Extensions.Configuration;
using Azure.AI.OpenAI;
using Azure.Identity;
using MerchantOS.Agent;
using MerchantOS.Business;
using Microsoft.Agents.AI;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.Hosting;

// Deliberately never invoked by CI. These calls can incur usage charges.
if(!args.Contains("--approve-cloud-queries")){
    Console.Error.WriteLine("Requires explicit approval of Azure query charges via --approve-cloud-queries.");
    return 2;
}
var builder=Host.CreateApplicationBuilder(new HostApplicationBuilderSettings {EnvironmentName=Environments.Development});
builder.Configuration["Policy:Mode"]="azure";
using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(60));
var ct=timeout.Token;
var endpoint=PosGateway.TrustedUri(builder.Configuration["AzureOpenAI:Endpoint"]
    ??throw new InvalidOperationException("AzureOpenAI endpoint required."),false);
var deployment=builder.Configuration["AzureOpenAI:Deployment"]??throw new InvalidOperationException("Deployment required.");
var policy=await new PolicySearch(builder.Configuration,builder.Environment).Search("replenishment","Administrator",ct);
if(policy.Status!="ok" || policy.Sources.Length==0)throw new InvalidOperationException("No current policy evidence.");
var credential=builder.Configuration.GetValue<bool>("Policy:UseAzureCliCredential")
    ? (Azure.Core.TokenCredential)new AzureCliCredential() : new ManagedIdentityCredential();
using var client=new UsageTrackingChatClient(new AzureOpenAIClient(endpoint,credential).GetChatClient(deployment).AsIChatClient());
var agent=client.AsAIAgent(name:"SyntheticPolicySmoke",instructions:"Use the supplied fictional policy and return its citation.");
var selected=policy.Sources[0];
if(!PolicyCorpus.Load().Any(c=>c.Current && c.DocumentId==selected.DocumentId && c.Version==selected.Version &&
    c.SectionId==selected.SectionId && c.Text==selected.Text))
    throw new InvalidOperationException("Search result does not match the bundled fictional corpus.");
var citation=selected.Citation;
var result=await agent.RunAsync("Fictional policy: "+policy.Sources[0].Text+" Citation: "+citation,cancellationToken:ct);
if(!result.Text.Contains(citation,StringComparison.Ordinal))throw new InvalidOperationException("Citation missing.");
Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(new {search="verified",inference="verified",citationMatched=true,usage=client.Usage}));
return 0;
