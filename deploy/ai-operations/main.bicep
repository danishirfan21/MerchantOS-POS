targetScope = 'resourceGroup'

@description('Short unique prefix, lowercase letters and digits.')
@minLength(3)
@maxLength(12)
param prefix string
param location string = resourceGroup().location
@description('Private HTTPS POS API reachable from the integration subnet.')
param posUrl string
@description('Budget notification address. Empty disables the optional budget.')
param budgetEmail string = ''
param monthlyBudget int = 700
param budgetStart string = utcNow('yyyy-MM-01')
@description('Optional model deployment. Requires quota and regional availability.')
param createModel bool = false
param modelName string = 'gpt-4o-mini'
param modelVersion string = '2024-07-18'
param modelCapacity int = 10

var suffix = uniqueString(resourceGroup().id, prefix)
var stem = '${prefix}-${suffix}'
var storageName = toLower('st${take(prefix, 8)}${suffix}')
resource network 'Microsoft.Network/virtualNetworks@2023-11-01' = {
  name: '${stem}-vnet'
  location: location
  properties: {
    addressSpace: { addressPrefixes: ['10.82.0.0/16'] }
    subnets: [
      {
        name: 'integration'
        properties: {
          addressPrefix: '10.82.1.0/24'
          delegations: [
            {
              name: 'web'
              properties: { serviceName: 'Microsoft.Web/serverFarms' }
            }
          ]
        }
      }
      {
        name: 'private-endpoints'
        properties: {
          addressPrefix: '10.82.2.0/24'
          privateEndpointNetworkPolicies: 'Disabled'
        }
      }
    ]
  }
}
resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: '${stem}-plan'
  location: location
  sku: { name: 'P1v3', tier: 'PremiumV3', capacity: 1 }
  kind: 'app'
  properties: {}
}
resource insights 'Microsoft.Insights/components@2020-02-02' = {
  name: '${stem}-insights'
  location: location
  kind: 'web'
  properties: {
    Application_Type: 'web'
    IngestionMode: 'ApplicationInsights'
  }
}
resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageName
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowSharedKeyAccess: false
    publicNetworkAccess: 'Disabled'
    allowBlobPublicAccess: false
  }
}
resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
}
resource stateContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: 'monitor-state'
  properties: { publicAccess: 'None' }
}
resource search 'Microsoft.Search/searchServices@2023-11-01' = {
  name: '${stem}-search'
  location: location
  sku: { name: 'basic' }
  properties: {
    replicaCount: 1
    partitionCount: 1
    publicNetworkAccess: 'disabled'
    disableLocalAuth: true
  }
}
resource openai 'Microsoft.CognitiveServices/accounts@2023-05-01' = {
  name: '${stem}-aoai'
  location: location
  kind: 'OpenAI'
  sku: { name: 'S0' }
  properties: {
    customSubDomainName: '${stem}-aoai'
    publicNetworkAccess: 'Disabled'
    disableLocalAuth: true
  }
}
resource model 'Microsoft.CognitiveServices/accounts/deployments@2023-05-01' = if (createModel) {
  parent: openai
  name: 'operations'
  sku: { name: 'Standard', capacity: modelCapacity }
  properties: {
    model: { format: 'OpenAI', name: modelName, version: modelVersion }
  }
}
resource vault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: '${prefix}-${take(suffix, 8)}-kv'
  location: location
  properties: {
    tenantId: tenant().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enablePurgeProtection: true
    softDeleteRetentionInDays: 90
    publicNetworkAccess: 'Disabled'
  }
}
var commonSettings = [
  { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: insights.properties.ConnectionString }
  { name: 'Pos__Url', value: posUrl }
]
resource agent 'Microsoft.Web/sites@2023-12-01' = {
  name: '${stem}-agent'
  location: location
  kind: 'app'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    publicNetworkAccess: 'Disabled'
    virtualNetworkSubnetId: '${network.id}/subnets/integration'
    vnetRouteAllEnabled: true
    siteConfig: {
      netFrameworkVersion: 'v10.0'
      minTlsVersion: '1.2'
      scmMinTlsVersion: '1.2'
      ftpsState: 'Disabled'
      appSettings: concat(commonSettings, [
        { name: 'Mcp__Url', value: 'https://${stem}-mcp.azurewebsites.net/mcp' }
        { name: 'Agent__Mode', value: 'deterministic' }
        { name: 'AzureOpenAI__Endpoint', value: openai.properties.endpoint }
        { name: 'AzureOpenAI__Deployment', value: 'operations' }
        { name: 'AzureOpenAI__AllowBusinessData', value: 'false' }
      ])
    }
  }
}
resource mcp 'Microsoft.Web/sites@2023-12-01' = {
  name: '${stem}-mcp'
  location: location
  kind: 'app'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    publicNetworkAccess: 'Disabled'
    virtualNetworkSubnetId: '${network.id}/subnets/integration'
    vnetRouteAllEnabled: true
    siteConfig: {
      netFrameworkVersion: 'v10.0'
      minTlsVersion: '1.2'
      scmMinTlsVersion: '1.2'
      ftpsState: 'Disabled'
      appSettings: concat(commonSettings, [
        { name: 'Policy__Mode', value: 'azure' }
        { name: 'Policy__Endpoint', value: 'https://${search.name}.search.windows.net' }
      ])
    }
  }
}
resource func 'Microsoft.Web/sites@2023-12-01' = {
  name: '${stem}-monitor'
  location: location
  kind: 'functionapp'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    publicNetworkAccess: 'Disabled'
    virtualNetworkSubnetId: '${network.id}/subnets/integration'
    vnetRouteAllEnabled: true
    siteConfig: {
      netFrameworkVersion: 'v10.0'
      minTlsVersion: '1.2'
      scmMinTlsVersion: '1.2'
      ftpsState: 'Disabled'
      alwaysOn: true
      appSettings: concat(commonSettings, [
        { name: 'FUNCTIONS_EXTENSION_VERSION', value: '~4' }
        { name: 'FUNCTIONS_WORKER_RUNTIME', value: 'dotnet-isolated' }
        { name: 'AzureWebJobsStorage__accountName', value: storage.name }
        { name: 'AzureWebJobs.InventoryMonitor.Disabled', value: 'true' }
        { name: 'Monitoring__Enabled', value: 'false' }
        { name: 'Monitoring__StateBlobUri', value: '${storage.properties.primaryEndpoints.blob}monitor-state/state.json' }
      ])
    }
  }
}
resource openaiUser 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(openai.id, agent.id, '5e0bd9bd-7b93-4f28-af87-19fc36ad61bd')
  scope: openai
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '5e0bd9bd-7b93-4f28-af87-19fc36ad61bd')
    principalId: agent.identity.principalId
    principalType: 'ServicePrincipal'
  }
}
resource searchReader 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(search.id, mcp.id, '1407120a-92aa-4202-b7e9-c0e197c71c8f')
  scope: search
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '1407120a-92aa-4202-b7e9-c0e197c71c8f')
    principalId: mcp.identity.principalId
    principalType: 'ServicePrincipal'
  }
}
resource blobOwner 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, func.id, 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b')
  scope: storage
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b')
    principalId: func.identity.principalId
    principalType: 'ServicePrincipal'
  }
}
resource webDns 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: 'privatelink.azurewebsites.net'
  location: 'global'
}
resource webLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: webDns
  name: '${stem}-link'
  location: 'global'
  properties: {
    registrationEnabled: false
    virtualNetwork: { id: network.id }
  }
}
resource agentPe 'Microsoft.Network/privateEndpoints@2023-11-01' = {
  name: '${stem}-agent-pe'
  location: location
  properties: {
    subnet: { id: '${network.id}/subnets/private-endpoints' }
    privateLinkServiceConnections: [
      {
        name: 'agent'
        properties: {
          privateLinkServiceId: agent.id
          groupIds: ['sites']
        }
      }
    ]
  }
}
resource agentZoneGroup 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2023-11-01' = {
  parent: agentPe
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'web'
        properties: { privateDnsZoneId: webDns.id }
      }
    ]
  }
}
resource mcpPe 'Microsoft.Network/privateEndpoints@2023-11-01' = {
  name: '${stem}-mcp-pe'
  location: location
  properties: {
    subnet: { id: '${network.id}/subnets/private-endpoints' }
    privateLinkServiceConnections: [
      {
        name: 'mcp'
        properties: {
          privateLinkServiceId: mcp.id
          groupIds: ['sites']
        }
      }
    ]
  }
}
resource mcpZoneGroup 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2023-11-01' = {
  parent: mcpPe
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'web'
        properties: { privateDnsZoneId: webDns.id }
      }
    ]
  }
}
resource funcPe 'Microsoft.Network/privateEndpoints@2023-11-01' = {
  name: '${stem}-func-pe'
  location: location
  properties: {
    subnet: { id: '${network.id}/subnets/private-endpoints' }
    privateLinkServiceConnections: [
      {
        name: 'func'
        properties: {
          privateLinkServiceId: func.id
          groupIds: ['sites']
        }
      }
    ]
  }
}
resource funcZoneGroup 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2023-11-01' = {
  parent: funcPe
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'web'
        properties: { privateDnsZoneId: webDns.id }
      }
    ]
  }
}
resource searchDns 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: 'privatelink.search.windows.net'
  location: 'global'
}
resource searchLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: searchDns
  name: '${stem}-link'
  location: 'global'
  properties: {
    registrationEnabled: false
    virtualNetwork: { id: network.id }
  }
}
resource searchPe 'Microsoft.Network/privateEndpoints@2023-11-01' = {
  name: '${stem}-search-pe'
  location: location
  properties: {
    subnet: { id: '${network.id}/subnets/private-endpoints' }
    privateLinkServiceConnections: [
      {
        name: 'search'
        properties: {
          privateLinkServiceId: search.id
          groupIds: ['searchService']
        }
      }
    ]
  }
}
resource searchZoneGroup 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2023-11-01' = {
  parent: searchPe
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'search'
        properties: { privateDnsZoneId: searchDns.id }
      }
    ]
  }
}
resource openaiDns 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: 'privatelink.openai.azure.com'
  location: 'global'
}
resource openaiLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: openaiDns
  name: '${stem}-link'
  location: 'global'
  properties: {
    registrationEnabled: false
    virtualNetwork: { id: network.id }
  }
}
resource openaiPe 'Microsoft.Network/privateEndpoints@2023-11-01' = {
  name: '${stem}-openai-pe'
  location: location
  properties: {
    subnet: { id: '${network.id}/subnets/private-endpoints' }
    privateLinkServiceConnections: [
      {
        name: 'openai'
        properties: {
          privateLinkServiceId: openai.id
          groupIds: ['account']
        }
      }
    ]
  }
}
resource openaiZoneGroup 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2023-11-01' = {
  parent: openaiPe
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'openai'
        properties: { privateDnsZoneId: openaiDns.id }
      }
    ]
  }
}
resource blobDns 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: 'privatelink.blob.'
  location: 'global'
}
resource blobLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: blobDns
  name: '${stem}-link'
  location: 'global'
  properties: {
    registrationEnabled: false
    virtualNetwork: { id: network.id }
  }
}
resource storagePe 'Microsoft.Network/privateEndpoints@2023-11-01' = {
  name: '${stem}-storage-pe'
  location: location
  properties: {
    subnet: { id: '${network.id}/subnets/private-endpoints' }
    privateLinkServiceConnections: [
      {
        name: 'storage'
        properties: {
          privateLinkServiceId: storage.id
          groupIds: ['blob']
        }
      }
    ]
  }
}
resource storageZoneGroup 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2023-11-01' = {
  parent: storagePe
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'blob'
        properties: { privateDnsZoneId: blobDns.id }
      }
    ]
  }
}
resource vaultDns 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: 'privatelink.vaultcore.azure.net'
  location: 'global'
}
resource vaultLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: vaultDns
  name: '${stem}-link'
  location: 'global'
  properties: {
    registrationEnabled: false
    virtualNetwork: { id: network.id }
  }
}
resource vaultPe 'Microsoft.Network/privateEndpoints@2023-11-01' = {
  name: '${stem}-vault-pe'
  location: location
  properties: {
    subnet: { id: '${network.id}/subnets/private-endpoints' }
    privateLinkServiceConnections: [
      {
        name: 'vault'
        properties: {
          privateLinkServiceId: vault.id
          groupIds: ['vault']
        }
      }
    ]
  }
}
resource vaultZoneGroup 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2023-11-01' = {
  parent: vaultPe
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'vault'
        properties: { privateDnsZoneId: vaultDns.id }
      }
    ]
  }
}
resource budget 'Microsoft.Consumption/budgets@2023-11-01' = if (!empty(budgetEmail)) {
  name: '${stem}-monthly'
  properties: {
    category: 'Cost'
    amount: monthlyBudget
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: budgetStart
      endDate: dateTimeAdd(budgetStart, 'P1Y')
    }
    notifications: {
      Actual80: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 80
        contactEmails: [budgetEmail]
      }
      Actual100: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 100
        contactEmails: [budgetEmail]
      }
    }
  }
}
output agentHost string = agent.properties.defaultHostName
output mcpHost string = mcp.properties.defaultHostName
output monitorHost string = func.properties.defaultHostName
output searchEndpoint string = 'https://${search.name}.search.windows.net'
output stateBlob string = '${storage.properties.primaryEndpoints.blob}monitor-state/state.json'
