using Microsoft.Extensions.AI;
using System.Runtime.CompilerServices;
using System.Text.Json;
namespace MerchantOS.Agent;

// A deterministic chat provider exercises the same Agent Framework tool loop as the Azure adapter.
public sealed class FixtureChatClient(string question,Func<IReadOnlyList<Evidence>> evidence) : IChatClient
{
    int step;
    public Task<ChatResponse> GetResponseAsync(IEnumerable<ChatMessage> messages,ChatOptions? options=null,CancellationToken cancellationToken=default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var q=question.ToLowerInvariant();
        string? tool=null;Dictionary<string,object?> args=[];
        var current=Interlocked.Increment(ref step);
        if((q.Contains("policy")||q.Contains("policies")||q.Contains("replenish")) && (q.Contains("stock")||q.Contains("inventory"))){
            if(current==1){tool="search_catalog";args=new(){{"search",""},{"category",""}};}
            else if(current==2){tool="get_sales_summary";args=new(){{"range","week"}};}
            else if(current==3){tool="search_retail_policies";args=new(){{"query","replenishment"}};}
        } else if(current==1 && (q.Contains("policy")||q.Contains("policies"))){
            tool="search_retail_policies";args=new(){{"query",q.Contains("return")?"returns":"replenishment"}};
        } else if(current==1){
            if(q.Contains("order")&&!q.Contains("sales")){
                var marker=question.IndexOf("MOS-",StringComparison.OrdinalIgnoreCase);
                var search=marker<0?"":question[marker..].Split(' ','?',',')[0];
                tool="search_historical_orders";args=new(){{"search",search},{"range",search.Length>0?"all":"month"},{"page",1}};
            } else if(q.Contains("stock")||q.Contains("inventory")){
                tool="search_catalog";args=new(){{"search",""},{"category",""}};
            } else if(q.Contains("sales")||q.Contains("revenue")||q.Contains("payment")){
                var range=q.Contains("yesterday")?"yesterday":q.Contains("week")?"week":q.Contains("month")?"month":"today";
                tool="get_sales_summary";args=new(){{"range",range}};
            }
        } else if(current==2&&q.Contains("order")&&!q.Contains("sales")){
            var result=evidence().FirstOrDefault(e=>e.Tool=="search_historical_orders");
            if(result is not null){
                var first=result.Data.GetProperty("items").EnumerateArray().FirstOrDefault();
                if(first.ValueKind==JsonValueKind.Object){tool="get_order_details";args=new(){{"id",first.GetProperty("id").GetString()}};}
            }
        }
        var message=tool is null ? new ChatMessage(ChatRole.Assistant,"Analysis complete.")
            : new ChatMessage(ChatRole.Assistant,[new FunctionCallContent("fixture-"+current,tool,args)]);
        return Task.FromResult(new ChatResponse(message));
    }
    public async IAsyncEnumerable<ChatResponseUpdate> GetStreamingResponseAsync(IEnumerable<ChatMessage> messages,ChatOptions? options=null,[EnumeratorCancellation] CancellationToken cancellationToken=default)
    {
        var response=await GetResponseAsync(messages,options,cancellationToken);
        foreach(var update in response.ToChatResponseUpdates())yield return update;
    }
    public object? GetService(Type serviceType,object? serviceKey=null)=>serviceType.IsInstanceOfType(this)?this:null;
    public void Dispose(){}
}
