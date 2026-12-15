// Phase 3 cutover template. Nothing here is deployed yet - it exists so that
// the day the roles land, provisioning is one command:
//   az deployment group create -g rg-aipoc-dev-chn -f infra/main.bicep -p prefix=aipoc

targetScope = 'resourceGroup'

@description('Short name prefix for all resources')
param prefix string = 'aipoc'

@description('Primary region')
param location string = resourceGroup().location

@description('Foundry endpoint already in place')
param aiEndpoint string = 'https://ai-bank-poc-resource.cognitiveservices.azure.com'

param acsDataLocation string = 'unitedstates'

var storageName = toLower('st${prefix}${uniqueString(resourceGroup().id)}')
var appName = 'func-${prefix}-${uniqueString(resourceGroup().id)}'
var kvName = 'kv-${prefix}-${uniqueString(resourceGroup().id)}'

// ---------------------------------------------------------------- storage
resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageName
  location: location
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    minimumTlsVersion: 'TLS1_2'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false // force identity-based access from day one
    supportsHttpsTrafficOnly: true
  }
}

resource blobs 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource preboardingContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobs
  name: 'preboarding'
}

// ---------------------------------------------------------------- key vault
resource vault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: kvName
  location: location
  properties: {
    sku: { family: 'A', name: 'standard' }
    tenantId: subscription().tenantId
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
  }
}

// ---------------------------------------------------------------- functions
resource plan 'Microsoft.Web/serverfarms@2022-09-01' = {
  name: 'plan-${prefix}'
  location: location
  sku: { name: 'Y1', tier: 'Dynamic' }
  kind: 'functionapp'
  properties: { reserved: true }
}

resource func 'Microsoft.Web/sites@2022-09-01' = {
  name: appName
  location: location
  kind: 'functionapp,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'PYTHON|3.11'
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      appSettings: [
        { name: 'AzureWebJobsStorage__accountName', value: storageName }
        { name: 'AI_AUTH', value: 'entra' }
        { name: 'AI_ENDPOINT', value: aiEndpoint }
        { name: 'STORAGE', value: 'azure' }
        { name: 'NOTIFY', value: 'acs' }
        { name: 'SECRETS', value: 'keyvault' }
        { name: 'EVENTLOG', value: 'postgres' }
        { name: 'KEYVAULT_URI', value: 'https://${kvName}.vault.azure.net/' }
      ]
    }
  }
}

// ---------------------------------------------------------------- ACS
resource acs 'Microsoft.Communication/communicationServices@2023-04-01' = {
  name: 'acs-${prefix}'
  location: 'global'
  properties: { dataLocation: acsDataLocation }
}

// NOTE: role assignments to the function app identity require Owner or
// User Access Administrator. Kept out of this file on purpose - they belong in
// a separate, reviewed step, not in an app deployment.
//   Storage Blob Data Contributor      -> func.identity.principalId on storage
//   Key Vault Secrets User             -> func.identity.principalId on vault

output functionAppName string = func.name
output functionAppPrincipalId string = func.identity.principalId
output storageAccount string = storage.name
output keyVaultName string = vault.name
output acsEndpoint string = 'https://${acs.name}.communication.azure.com'
