FROM mcr.microsoft.com/dotnet/sdk:10.0.405@sha256:20ea3ff66cb468380b277c332b64cf816a385e44179a11f43fbd9385de4b0f60 AS build
WORKDIR /src
COPY services/merchant-api/MerchantOS.Api.csproj ./services/merchant-api/
RUN dotnet restore services/merchant-api/MerchantOS.Api.csproj
COPY services/merchant-api/ ./services/merchant-api/
RUN dotnet publish services/merchant-api/MerchantOS.Api.csproj -c Release -o /publish --no-restore
FROM mcr.microsoft.com/dotnet/aspnet:10.0.16@sha256:482bca7e7729e4a3231f67968b91a9ae167943e8d9f1c9b3e8f4ec0216c3afeb
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /publish/ ./
ENV ASPNETCORE_URLS=https://+:8443 DOTNET_EnableDiagnostics=0
USER $APP_UID
EXPOSE 8443
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s CMD ["dotnet","MerchantOS.Api.dll","--healthcheck"]
ENTRYPOINT ["dotnet","MerchantOS.Api.dll"]
