using MerchantOS.Agent;
using MerchantOS.Business;
using Xunit;
public sealed class BoundaryTests
{
 [Theory]
 [InlineData("http://example.com",true)]
 [InlineData("http://127.0.0.1",false)]
 [InlineData("https://user:pass@example.com",true)]
 [InlineData("https://example.com/?secret=x",true)]
 public void RejectsUntrustedEndpoints(string url,bool dev)=>
    Assert.Throws<InvalidOperationException>(()=>PosGateway.TrustedUri(url,dev));
 [Fact] public void AllowsDevelopmentLoopbackAndHttps(){
    Assert.True(PosGateway.TrustedUri("http://127.0.0.1:5093/mcp",true).IsLoopback);
    Assert.Equal("https",PosGateway.TrustedUri("https://example.com",false).Scheme);
 }
 [Fact] public void ActivityIsBoundedAndScoped(){
    var store=new ActivityStore();var a=Guid.NewGuid();var b=Guid.NewGuid();
    for(int i=0;i<60;i++)store.Add(a,new(Guid.NewGuid().ToString(),"conversation",DateTimeOffset.UtcNow,"deterministic",["get_sales_summary"]));
    Assert.Equal(50,store.Read(a).Length);Assert.Empty(store.Read(b));
 }
}
