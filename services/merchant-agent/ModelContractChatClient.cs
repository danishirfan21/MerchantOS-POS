using Microsoft.Extensions.AI;
using System.Runtime.CompilerServices;
using System.Text.Json;
namespace MerchantOS.Agent;

// Offline contract probe for the same wrappers used by Azure mode. Development only.
public sealed class ModelContractChatClient : IChatClient
{
    int step;
    public Task<ChatResponse> GetResponseAsync(IEnumerable<ChatMessage> messages,ChatOptions? options=null,CancellationToken cancellationToken=default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var current=Interlocked.Increment(ref step);
        string? tool=null;Dictionary<string,object?> args=[];
        if(current==1){tool="search_catalog";args=new(){{"search",""},{"category",""}};}
        if(current==2){
            var result=messages.SelectMany(m=>m.Contents).OfType<FunctionResultContent>().Last().Result?.ToString()
                ??throw new InvalidOperationException("Missing model tool result.");
            using var json=JsonDocument.Parse(result);
            var id=json.RootElement[0].GetProperty("id").GetString();
            if(id is null || !id.StartsWith("REF",StringComparison.Ordinal) || result.Contains("Fixture phone",StringComparison.Ordinal))
                throw new InvalidOperationException("Model projection failed.");
            tool="get_inventory_level";args=new(){{"id",id}};
        }
        if(current==3){tool="search_retail_policies";args=new(){{"query","replenishment"}};}
        if(current==4){
            var result=messages.SelectMany(m=>m.Contents).OfType<FunctionResultContent>().Last().Result?.ToString()
                ??throw new InvalidOperationException("Missing policy result.");
            using var json=JsonDocument.Parse(result);
            var source=json.RootElement.GetProperty("sources")[0];
            if(string.IsNullOrWhiteSpace(source.GetProperty("text").GetString()) ||
               !source.GetProperty("citation").GetString()!.StartsWith("replenishment@",StringComparison.Ordinal))
                throw new InvalidOperationException("Policy projection failed.");
        }
        var message=tool is null?new ChatMessage(ChatRole.Assistant,"Contract complete.")
            :new ChatMessage(ChatRole.Assistant,[new FunctionCallContent("contract-"+current,tool,args)]);
        return Task.FromResult(new ChatResponse(message));
    }
    public async IAsyncEnumerable<ChatResponseUpdate> GetStreamingResponseAsync(IEnumerable<ChatMessage> messages,ChatOptions? options=null,
        [EnumeratorCancellation] CancellationToken cancellationToken=default){
        foreach(var update in (await GetResponseAsync(messages,options,cancellationToken)).ToChatResponseUpdates())yield return update;
    }
    public object? GetService(Type type,object? key=null)=>type.IsInstanceOfType(this)?this:null;
    public void Dispose(){}
}
