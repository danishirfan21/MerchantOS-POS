namespace MerchantOS.Agent;
public sealed record ActivityEntry(string CorrelationId,string ConversationId,DateTimeOffset Time,string Mode,string[] Tools);
public sealed class ActivityStore
{
    readonly object gate=new();
    readonly Dictionary<Guid,List<ActivityEntry>> entries=[];
    public void Add(Guid user,ActivityEntry entry){
        lock(gate){
            if(!entries.TryGetValue(user,out var list)){
                if(entries.Count>=100)entries.Remove(entries.Keys.First());
                entries[user]=list=[];
            }
            list.Insert(0,entry);
            if(list.Count>50)list.RemoveRange(50,list.Count-50);
        }
    }
    public ActivityEntry[] Read(Guid user){lock(gate)return entries.TryGetValue(user,out var list)?list.ToArray():[];}
}
