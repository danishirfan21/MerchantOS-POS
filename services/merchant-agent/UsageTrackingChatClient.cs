using Microsoft.Extensions.AI;
using System.Runtime.CompilerServices;
namespace MerchantOS.Agent;

public sealed record TokenUsage(long? Input,long? Output,long? Total);
public sealed class UsageTrackingChatClient(IChatClient inner) : IChatClient
{
    long? input,output,total;
    void Record(UsageDetails? usage)
    {
        if(usage is null)return;
        if(usage.InputTokenCount is long i)input=(input??0)+i;
        if(usage.OutputTokenCount is long o)output=(output??0)+o;
        if(usage.TotalTokenCount is long t)total=(total??0)+t;
    }
    public TokenUsage? Usage=>input is null && output is null && total is null?null:new(input,output,total);
    public async Task<ChatResponse> GetResponseAsync(IEnumerable<ChatMessage> messages,ChatOptions? options=null,CancellationToken cancellationToken=default)
    {
        var response=await inner.GetResponseAsync(messages,options,cancellationToken);
        Record(response.Usage);return response;
    }
    public async IAsyncEnumerable<ChatResponseUpdate> GetStreamingResponseAsync(IEnumerable<ChatMessage> messages,ChatOptions? options=null,
        [EnumeratorCancellation] CancellationToken cancellationToken=default)
    {
        UsageDetails? last=null;
        await foreach(var update in inner.GetStreamingResponseAsync(messages,options,cancellationToken)){
            foreach(var content in update.Contents.OfType<UsageContent>())last=content.Details;
            yield return update;
        }
        Record(last);
    }
    public object? GetService(Type serviceType,object? serviceKey=null)=>serviceType.IsInstanceOfType(this)?this:inner.GetService(serviceType,serviceKey);
    public void Dispose()=>inner.Dispose();
}
