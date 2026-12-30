using OpenTelemetry.Trace;
using Azure.Monitor.OpenTelemetry.Exporter;
using Microsoft.Azure.Functions.Worker.Builder;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.DependencyInjection;
using MerchantOS.Monitor;
var builder=FunctionsApplication.CreateBuilder(args);
if(!string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("APPLICATIONINSIGHTS_CONNECTION_STRING")))
    builder.Services.AddOpenTelemetry().WithTracing(t=>t.AddSource("MerchantOS.Monitor").AddAzureMonitorTraceExporter());
builder.Services.AddSingleton<IMonitorStore,BlobMonitorStore>();
builder.Services.AddSingleton<IReadOnlyStockSource,UnapprovedStockSource>();
builder.Services.AddSingleton<IExceptionSummarizer,AgentSummarizer>();
builder.Build().Run();
