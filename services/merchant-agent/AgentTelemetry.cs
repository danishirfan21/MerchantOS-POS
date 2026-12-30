using System.Diagnostics;
using System.Diagnostics.Metrics;
namespace MerchantOS.Agent;
public static class AgentTelemetry
{
    public static readonly ActivitySource Activities=new("MerchantOS.Agents");
    static readonly Meter Meter=new("MerchantOS.Agents");
    public static readonly Counter<long> Runs=Meter.CreateCounter<long>("merchantos.agent.runs");
    public static readonly Histogram<double> Duration=Meter.CreateHistogram<double>("merchantos.agent.duration","ms");
}
