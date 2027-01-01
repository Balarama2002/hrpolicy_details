import React, { useState, useEffect, useMemo } from 'react';
import {
  Database, HardDrive, MessageSquare, Cpu, CheckCircle2, Plus, Trash2,
  RefreshCw, Loader2, AlertCircle, Check, X, KeyRound, ShieldCheck, Cloud, Zap, Briefcase,
  FolderOpen, FileText, ChevronRight, Search, ArrowLeft
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getBackendOrigin } from '../../services/hostingerAuthService';
import ProviderLogo from './ProviderLogo';

const PROVIDER_CATALOG = {
  source_drive: {
    title: 'Enterprise Data Sources & Document Drives',
    subtitle: 'Connect your organization document repositories for automated policy indexing',
    icon: HardDrive,
    accent: 'blue',
    providers: [
      {
        id: 'google_drive',
        name: 'Google Drive',
        category: 'source_drive',
        badge: 'Document Source',
        description: 'Index HR policies directly from Google Drive folders',
        authModes: [
          { value: 'service_account', label: 'Service Account JSON (Zero-Popup)' },
          { value: 'oauth2', label: 'OAuth2 Client Credentials' },
        ],
        fieldsByAuthMode: {
          service_account: [
            { key: 'target_resource', label: 'Root Folder ID or URL (Optional)', placeholder: 'Leave blank to browse entire Drive after connecting', required: false },
            { key: 'email', label: 'Service Account Email *', placeholder: 'sa@project.iam.gserviceaccount.com', required: true },
            { key: 'privateKey', label: 'Service Account Private Key *', placeholder: '-----BEGIN PRIVATE KEY----- ...', type: 'password', required: true },
          ],
          oauth2: [
            { key: 'target_resource', label: 'Root Folder ID or URL (Optional)', placeholder: 'Leave blank to browse entire Drive after connecting', required: false },
            { key: 'clientId', label: 'Google OAuth2 Client ID *', placeholder: 'xxxx.apps.googleusercontent.com', required: true },
            { key: 'clientSecret', label: 'Google OAuth2 Client Secret *', placeholder: 'GOCSPX-...', type: 'password', required: true },
          ],
        },
      },
      {
        id: 'aws_s3',
        name: 'AWS S3',
        category: 'source_drive',
        badge: 'Object Storage',
        description: 'Connect Amazon S3 or S3-compatible policy buckets',
        authModes: [{ value: 'access_key', label: 'IAM Access Key & Secret' }],
        fields: [
          { key: 'target_resource', label: 'Bucket Name & Prefix *', placeholder: 'e.g. company-hr-policies/2026/', required: true },
          { key: 'region', label: 'AWS Region *', placeholder: 'ap-south-1', required: true },
          { key: 'accessKeyId', label: 'Access Key ID *', placeholder: 'AKIA...', required: true },
          { key: 'secret', label: 'Secret Access Key *', placeholder: '••••••••••••', type: 'password', required: true },
        ],
      },
      {
        id: 'sharepoint',
        name: 'Microsoft SharePoint',
        category: 'source_drive',
        badge: 'Microsoft 365',
        description: 'Sync enterprise libraries from SharePoint & OneDrive',
        authModes: [
          { value: 'app_only', label: 'Azure App-Only (Tenant + Client Secret)' },
          { value: 'oauth2', label: 'Microsoft OAuth2' },
        ],
        fieldsByAuthMode: {
          app_only: [
            { key: 'target_resource', label: 'Root Site / Folder ID (Optional)', placeholder: 'Defaults to root (browse folders after connecting)', defaultValue: 'root', required: false },
            { key: 'subdomain', label: 'SharePoint Subdomain *', placeholder: 'e.g. yourcompany (from yourcompany.sharepoint.com)', required: true },
            { key: 'tenantId', label: 'Azure Tenant ID *', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
            { key: 'clientId', label: 'Azure App Client ID *', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
            { key: 'clientSecret', label: 'Azure App Client Secret *', placeholder: '••••••••••••', type: 'password', required: true },
          ],
          oauth2: [
            { key: 'target_resource', label: 'Root Site / Folder ID (Optional)', placeholder: 'Defaults to root (browse folders after connecting)', defaultValue: 'root', required: false },
            { key: 'subdomain', label: 'SharePoint Subdomain *', placeholder: 'e.g. yourcompany (from yourcompany.sharepoint.com)', required: true },
            { key: 'azureTenantId', label: 'Azure Tenant ID *', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
            { key: 'clientId', label: 'Microsoft OAuth2 Client ID *', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
            { key: 'clientSecret', label: 'Microsoft OAuth2 Client Secret *', placeholder: '••••••••••••', type: 'password', required: true },
            { key: 'scopes', label: 'SharePoint OAuth Scopes (Optional)', placeholder: 'openid offline_access https://{subdomain}.sharepoint.com/.default', defaultValue: 'openid offline_access https://{subdomain}.sharepoint.com/.default', required: false },
          ],
        },
      },
      {
        id: 'onedrive',
        name: 'Microsoft OneDrive',
        category: 'source_drive',
        badge: 'Microsoft 365',
        description: 'Sync HR policy documents directly from OneDrive for Business',
        authModes: [{ value: 'oauth2', label: 'Microsoft Graph OAuth2' }],
        fieldsByAuthMode: {
          oauth2: [
            { key: 'target_resource', label: 'Root Folder Path / ID (Optional)', placeholder: 'Defaults to root', defaultValue: 'root', required: false },
            { key: 'tenantId', label: 'Azure Tenant ID *', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
            { key: 'clientId', label: 'Azure App Client ID *', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
            { key: 'clientSecret', label: 'Azure App Client Secret *', placeholder: '••••••••••••', type: 'password', required: true },
          ],
        },
      },
      {
        id: 'dropbox',
        name: 'Dropbox',
        category: 'source_drive',
        badge: 'Cloud Storage',
        description: 'Connect Dropbox Business folders for automated policy indexing',
        authModes: [{ value: 'oauth2', label: 'Dropbox Access / Refresh Token' }],
        fieldsByAuthMode: {
          oauth2: [
            { key: 'target_resource', label: 'Folder Path (Optional)', placeholder: 'e.g. /HR Policies', required: false },
            { key: 'clientId', label: 'Dropbox App Key (Optional)', placeholder: 'xxxxxxxxxxxxxxx', required: false },
            { key: 'secret', label: 'Dropbox Access / Refresh Token *', placeholder: 'sl.xxxx...', type: 'password', required: true },
          ],
        },
      },
      {
        id: 'box',
        name: 'Box',
        category: 'source_drive',
        badge: 'Enterprise Content',
        description: 'Index corporate policy libraries stored in Box',
        authModes: [{ value: 'oauth2', label: 'Box OAuth2 / Developer Token' }],
        fieldsByAuthMode: {
          oauth2: [
            { key: 'target_resource', label: 'Root Folder ID (Optional)', placeholder: '0 for All Files', defaultValue: '0', required: false },
            { key: 'clientId', label: 'Box Client ID (Optional)', placeholder: 'xxxxxxxx', required: false },
            { key: 'secret', label: 'Box Access / Developer Token *', placeholder: '••••••••••••', type: 'password', required: true },
          ],
        },
      },
      {
        id: 'sftp',
        name: 'SFTP Server',
        category: 'source_drive',
        badge: 'File Transfer',
        description: 'Pull policy PDFs and documents securely over SSH File Transfer Protocol',
        authModes: [{ value: 'password', label: 'Host + Username / Password or Key' }],
        fieldsByAuthMode: {
          password: [
            { key: 'host', label: 'SFTP Hostname *', placeholder: 'sftp.company.com', required: true },
            { key: 'port', label: 'Port', placeholder: '22', defaultValue: '22', required: false },
            { key: 'username', label: 'Username *', placeholder: 'hr_sync', required: true },
            { key: 'secret', label: 'Password / Private Key *', placeholder: '••••••••••••', type: 'password', required: true },
            { key: 'target_resource', label: 'Remote Directory Path *', placeholder: '/uploads/hr-policies', required: true },
          ],
        },
      },
      {
        id: 'azure_blob',
        name: 'Azure Blob Storage',
        category: 'source_drive',
        badge: 'Object Storage',
        description: 'Connect Azure Storage containers for enterprise policy ingestion',
        authModes: [{ value: 'sas_or_key', label: 'Storage Account Key / SAS Token' }],
        fieldsByAuthMode: {
          sas_or_key: [
            { key: 'accountName', label: 'Storage Account Name *', placeholder: 'companyhrstorage', required: true },
            { key: 'target_resource', label: 'Container Name & Prefix *', placeholder: 'hr-policies/2026/', required: true },
            { key: 'secret', label: 'Account Key or SAS Token *', placeholder: '••••••••••••', type: 'password', required: true },
          ],
        },
      },
    ],
  },
  channel: {
    title: 'Messaging Channels & Alerting Connectors',
    subtitle: 'Configure your organization chat bots and real-time quota alert channels',
    icon: MessageSquare,
    accent: 'indigo',
    providers: [
      {
        id: 'teams',
        name: 'Microsoft Teams',
        category: 'channel',
        badge: 'Enterprise Chat',
        description: 'Deliver HR Bot answers and breach alerts to Teams',
        authModes: [
          { value: 'webhook', label: 'Incoming Webhook / Bot Endpoint' },
          { value: 'oauth2', label: 'Teams App OAuth2' },
        ],
        fieldsByAuthMode: {
          webhook: [
            { key: 'target_resource', label: 'Channel / Team Name *', placeholder: 'e.g. #hr-management', required: true },
            { key: 'webhookUrl', label: 'Teams Incoming Webhook URL *', placeholder: 'https://...', type: 'password', required: true },
          ],
          oauth2: [
            { key: 'target_resource', label: 'Team / Channel ID (Optional)', placeholder: 'Leave blank to listen to all chats, or e.g. 19:abc...@thread.tacv2', required: false },
            { key: 'tenantId', label: 'Azure Tenant ID *', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
            { key: 'clientId', label: 'Teams App Client ID *', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
            { key: 'clientSecret', label: 'Teams App Client Secret *', placeholder: '••••••••••••', type: 'password', required: true },
          ],
        },
      },
      {
        id: 'slack',
        name: 'Slack',
        category: 'channel',
        badge: 'Workspace Chat',
        description: 'Connect Slack Bot Token or Incoming Webhook',
        authModes: [
          { value: 'bot_token', label: 'Slack Bot User OAuth Token' },
          { value: 'webhook', label: 'Incoming Webhook URL' },
        ],
        fieldsByAuthMode: {
          bot_token: [
            { key: 'accessToken', label: 'Slack Bot User OAuth Token *', placeholder: 'xoxb-...', type: 'password', required: true },
            { key: 'signatureSecret', label: 'Slack Signing Secret *', placeholder: 'From Slack App → Basic Information → Signing Secret', type: 'password', required: true },
          ],
          webhook: [
            { key: 'target_resource', label: 'Slack Channel *', placeholder: 'e.g. #hr-alerts', required: true },
            { key: 'webhookUrl', label: 'Slack Incoming Webhook URL *', placeholder: 'https://hooks.slack.com/services/...', type: 'password', required: true },
          ],
        },
      },
      {
        id: 'gchat',
        name: 'Google Chat (GChat)',
        category: 'channel',
        badge: 'Google Workspace',
        description: 'Connect Google Chat Spaces for HR bot & alerts',
        authModes: [
          { value: 'webhook', label: 'Space Webhook URL' },
          { value: 'oauth2', label: 'Google Chat Service Account' },
        ],
        fieldsByAuthMode: {
          webhook: [
            { key: 'target_resource', label: 'Space Name *', placeholder: 'e.g. HR Support Space', required: true },
            { key: 'webhookUrl', label: 'Space Webhook URL *', placeholder: 'https://chat.googleapis.com/v1/spaces/...', type: 'password', required: true },
          ],
          oauth2: [
            { key: 'target_resource', label: 'Space ID *', placeholder: 'spaces/AAAA...', required: true },
            { key: 'email', label: 'Service Account Email *', placeholder: 'gchat-bot@project.iam.gserviceaccount.com', required: true },
            { key: 'privateKey', label: 'Service Account Private Key *', placeholder: '-----BEGIN PRIVATE KEY----- ...', type: 'password', required: true },
          ],
        },
      },
    ],
  },
  ai_vector: {
    title: 'AI Models & Vector Database Configuration',
    subtitle: 'Bind dedicated vector stores and LLM providers scoped exclusively to your organization',
    icon: Cpu,
    accent: 'purple',
    sections: [
      {
        heading: 'Vector Databases',
        providers: [
          {
            id: 'pinecone',
            name: 'Pinecone',
            category: 'vector_db',
            badge: 'Managed Vector DB',
            description: 'Isolated namespace vector indexing & semantic search',
            authModes: [{ value: 'api_key', label: 'Pinecone API Key' }],
            fields: [
              { key: 'target_resource', label: 'Index Name *', placeholder: 'e.g. allhrpolicydetails', required: true },
              { key: 'environment', label: 'Environment / Host URL', placeholder: 'us-east-1-aws', required: false },
              { key: 'secret', label: 'Pinecone API Key *', placeholder: 'pcsk_...', type: 'password', required: true },
            ],
          },
          {
            id: 'chroma',
            name: 'ChromaDB',
            category: 'vector_db',
            badge: 'Open-Source Vector DB',
            description: 'Connect self-hosted or Cloud Chroma collections',
            authModes: [{ value: 'api_key', label: 'Endpoint + Auth Token' }],
            fields: [
              { key: 'target_resource', label: 'Collection Name *', placeholder: 'e.g. hr_policies', required: true },
              { key: 'endpoint', label: 'Chroma Server URL *', placeholder: 'https://chroma.yourdomain.com', required: true },
              { key: 'secret', label: 'Auth Token / API Key', placeholder: '••••••••', type: 'password', required: false },
            ],
          },
          {
            id: 'supabase',
            name: 'Supabase (pgvector)',
            category: 'vector_db',
            badge: 'Postgres Vector',
            description: 'Store & query embeddings in Supabase pgvector',
            authModes: [{ value: 'api_key', label: 'Project URL + Service Key' }],
            fields: [
              { key: 'endpoint', label: 'Host / Supabase Project URL *', placeholder: 'https://xyz.supabase.co', required: true },
              { key: 'secret', label: 'Secret Key (Service Role) *', placeholder: 'eyJhbGci...', type: 'password', required: true },
              { key: 'target_resource', label: 'Vector Table Name (Optional)', placeholder: 'documents', defaultValue: 'documents', required: false },
            ],
          },
        ],
      },
      {
        heading: 'LLM Model Providers',
        providers: [
          {
            id: 'gemini',
            name: 'Google Gemini',
            category: 'llm',
            badge: 'Google AI',
            description: 'Gemini Flash / Pro reasoning & embedding models',
            authModes: [{ value: 'api_key', label: 'Gemini API Key' }],
            fields: [
              {
                key: 'target_resource',
                label: 'Model ID *',
                type: 'select',
                required: true,
                options: [
                  { value: 'models/gemini-2.5-flash', label: 'Gemini 2.5 Flash (models/gemini-2.5-flash)' },
                  { value: 'models/gemini-2.5-pro', label: 'Gemini 2.5 Pro (models/gemini-2.5-pro)' },
                  { value: 'models/gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (models/gemini-2.5-flash-lite)' },
                  { value: 'models/gemini-2.0-flash', label: 'Gemini 2.0 Flash (models/gemini-2.0-flash)' },
                  { value: 'models/gemini-2.0-flash-lite', label: 'Gemini 2.0 Flash-Lite (models/gemini-2.0-flash-lite)' },
                  { value: 'models/gemini-1.5-pro', label: 'Gemini 1.5 Pro (models/gemini-1.5-pro)' },
                  { value: 'models/gemini-1.5-flash', label: 'Gemini 1.5 Flash (models/gemini-1.5-flash)' },
                ],
              },
              { key: 'secret', label: 'Gemini API Key *', placeholder: 'AIza...', type: 'password', required: true },
            ],
          },
          {
            id: 'openai',
            name: 'OpenAI',
            category: 'llm',
            badge: 'GPT Series',
            description: 'GPT-4o / GPT-4.1 & reasoning models',
            authModes: [{ value: 'api_key', label: 'OpenAI API Key' }],
            fields: [
              {
                key: 'target_resource',
                label: 'Model ID *',
                type: 'select',
                required: true,
                options: [
                  { value: 'gpt-4o-mini', label: 'GPT-4o Mini (gpt-4o-mini)' },
                  { value: 'gpt-4o', label: 'GPT-4o (gpt-4o)' },
                  { value: 'gpt-4.1', label: 'GPT-4.1 (gpt-4.1)' },
                  { value: 'gpt-4.1-mini', label: 'GPT-4.1 Mini (gpt-4.1-mini)' },
                  { value: 'gpt-4.1-nano', label: 'GPT-4.1 Nano (gpt-4.1-nano)' },
                  { value: 'o3-mini', label: 'o3-mini' },
                  { value: 'o1', label: 'o1' },
                  { value: 'gpt-4-turbo', label: 'GPT-4 Turbo (gpt-4-turbo)' },
                  { value: 'gpt-3.5-turbo', label: 'GPT-3.5 Turbo (gpt-3.5-turbo)' },
                ],
              },
              { key: 'secret', label: 'OpenAI API Key *', placeholder: 'sk-...', type: 'password', required: true },
            ],
          },
          {
            id: 'claude',
            name: 'Anthropic Claude',
            category: 'llm',
            badge: 'Claude Series',
            description: 'Claude Sonnet / Haiku enterprise reasoning models',
            authModes: [{ value: 'api_key', label: 'Anthropic API Key' }],
            fields: [
              {
                key: 'target_resource',
                label: 'Model ID *',
                type: 'select',
                required: true,
                options: [
                  { value: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4 (claude-sonnet-4-20250514)' },
                  { value: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet (claude-3-7-sonnet-latest)' },
                  { value: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet (claude-3-5-sonnet-latest)' },
                  { value: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku (claude-3-5-haiku-latest)' },
                  { value: 'claude-3-opus-latest', label: 'Claude 3 Opus (claude-3-opus-latest)' },
                ],
              },
              { key: 'secret', label: 'Anthropic API Key *', placeholder: 'sk-ant-...', type: 'password', required: true },
            ],
          },
          {
            id: 'mistral',
            name: 'Mistral AI',
            category: 'llm',
            badge: 'Mistral Cloud',
            description: 'Mistral Large / Small & Codestral models',
            authModes: [{ value: 'api_key', label: 'Mistral API Key' }],
            fields: [
              {
                key: 'target_resource',
                label: 'Model ID *',
                type: 'select',
                required: true,
                options: [
                  { value: 'mistral-large-latest', label: 'Mistral Large (mistral-large-latest)' },
                  { value: 'mistral-medium-latest', label: 'Mistral Medium (mistral-medium-latest)' },
                  { value: 'mistral-small-latest', label: 'Mistral Small (mistral-small-latest)' },
                  { value: 'pixtral-large-latest', label: 'Pixtral Large (pixtral-large-latest)' },
                  { value: 'codestral-latest', label: 'Codestral (codestral-latest)' },
                  { value: 'open-mistral-nemo', label: 'Mistral Nemo (open-mistral-nemo)' },
                ],
              },
              { key: 'secret', label: 'Mistral API Key *', placeholder: '••••••••', type: 'password', required: true },
            ],
          },
          {
            id: 'openrouter',
            name: 'OpenRouter',
            category: 'llm',
            badge: 'Multi-Model Gateway',
            description: 'Unified gateway for 100+ LLMs via one key',
            authModes: [{ value: 'api_key', label: 'OpenRouter API Key' }],
            fields: [
              {
                key: 'target_resource',
                label: 'Model Slug *',
                type: 'select',
                required: true,
                options: [
                  { value: 'google/gemini-2.5-flash', label: 'Google: Gemini 2.5 Flash' },
                  { value: 'google/gemini-2.5-pro', label: 'Google: Gemini 2.5 Pro' },
                  { value: 'openai/gpt-4o', label: 'OpenAI: GPT-4o' },
                  { value: 'openai/gpt-4o-mini', label: 'OpenAI: GPT-4o Mini' },
                  { value: 'anthropic/claude-3.5-sonnet', label: 'Anthropic: Claude 3.5 Sonnet' },
                  { value: 'meta-llama/llama-3.3-70b-instruct', label: 'Meta: Llama 3.3 70B Instruct' },
                  { value: 'deepseek/deepseek-r1', label: 'DeepSeek: R1' },
                  { value: 'mistralai/mistral-large', label: 'Mistral: Large' },
                ],
              },
              { key: 'secret', label: 'OpenRouter API Key *', placeholder: 'sk-or-...', type: 'password', required: true },
            ],
          },
        ],
      },
      {
        heading: 'Embedding Models',
        providers: [
          {
            id: 'gemini_embed',
            name: 'Google Gemini Embeddings',
            category: 'embedding',
            badge: 'Vector Embeddings',
            description: 'High-accuracy policy chunk embeddings via Gemini',
            authModes: [{ value: 'api_key', label: 'Gemini API Key' }],
            fields: [
              {
                key: 'target_resource',
                label: 'Embedding Model *',
                type: 'select',
                required: true,
                options: [
                  { value: 'models/gemini-embedding-001', label: 'Gemini Embedding 001 (models/gemini-embedding-001)' },
                  { value: 'models/text-embedding-004', label: 'Text Embedding 004 (models/text-embedding-004)' },
                  { value: 'models/embedding-001', label: 'Embedding 001 (models/embedding-001)' },
                ],
              },
              { key: 'secret', label: 'Gemini API Key *', placeholder: 'AIza...', type: 'password', required: true },
            ],
          },
          {
            id: 'openai_embed',
            name: 'OpenAI Embeddings',
            category: 'embedding',
            badge: 'Vector Embeddings',
            description: 'text-embedding-3-small / large dense vectors',
            authModes: [{ value: 'api_key', label: 'OpenAI API Key' }],
            fields: [
              {
                key: 'target_resource',
                label: 'Embedding Model *',
                type: 'select',
                required: true,
                options: [
                  { value: 'text-embedding-3-small', label: 'text-embedding-3-small (1536 dims)' },
                  { value: 'text-embedding-3-large', label: 'text-embedding-3-large (3072 dims)' },
                  { value: 'text-embedding-ada-002', label: 'text-embedding-ada-002 (Legacy)' },
                ],
              },
              { key: 'secret', label: 'OpenAI API Key *', placeholder: 'sk-...', type: 'password', required: true },
            ],
          },
          {
            id: 'mistral_embed',
            name: 'Mistral Embed',
            category: 'embedding',
            badge: 'Vector Embeddings',
            description: 'Mistral Cloud embedding model for RAG indexing',
            authModes: [{ value: 'api_key', label: 'Mistral API Key' }],
            fields: [
              {
                key: 'target_resource',
                label: 'Embedding Model *',
                type: 'select',
                required: true,
                options: [
                  { value: 'mistral-embed', label: 'mistral-embed (1024 dims)' },
                ],
              },
              { key: 'secret', label: 'Mistral API Key *', placeholder: '••••••••', type: 'password', required: true },
            ],
          },
          {
            id: 'cohere_embed',
            name: 'Cohere Embed & Rerank',
            category: 'embedding',
            badge: 'Embeddings / Reranker',
            description: 'Cohere multilingual embeddings & RAG reranking',
            authModes: [{ value: 'api_key', label: 'Cohere API Key' }],
            fields: [
              {
                key: 'target_resource',
                label: 'Embedding / Rerank Model *',
                type: 'select',
                required: true,
                options: [
                  { value: 'embed-english-v3.0', label: 'embed-english-v3.0' },
                  { value: 'embed-multilingual-v3.0', label: 'embed-multilingual-v3.0' },
                  { value: 'embed-english-light-v3.0', label: 'embed-english-light-v3.0' },
                  { value: 'rerank-english-v3.0', label: 'rerank-english-v3.0 (Reranker)' },
                  { value: 'rerank-multilingual-v3.0', label: 'rerank-multilingual-v3.0 (Reranker)' },
                ],
              },
              { key: 'secret', label: 'Cohere API Key *', placeholder: '••••••••', type: 'password', required: true },
            ],
          },
        ],
      },
    ],
  },
  business_apps: {
    title: 'Enterprise Ticketing & HRMS Portals',
    subtitle: 'Optional integrations for IT/HR ticket creation and employee directory sync (not required for workspace deployment)',
    icon: Briefcase,
    accent: 'indigo',
    sections: [
      {
        title: '1. Ticketing & ITSM Tools',
        subtitle: 'Route HR & IT support requests automatically to your service desk',
        providers: [
          {
            id: 'jira',
            name: 'Jira',
            category: 'itsm',
            badge: 'ITSM / Ticketing',
            description: 'Create and track HR & IT support tickets in Atlassian Jira',
            authModes: [{ value: 'api_token', label: 'Atlassian API Token' }],
            fieldsByAuthMode: {
              api_token: [
                { key: 'target_resource', label: 'Jira Site URL *', placeholder: 'https://your-company.atlassian.net', required: true },
                { key: 'email', label: 'Atlassian Account Email *', placeholder: 'admin@company.com', required: true },
                { key: 'secret', label: 'Jira API Token *', placeholder: 'ATATT3x...', type: 'password', required: true },
              ],
            },
          },
          {
            id: 'servicenow',
            name: 'ServiceNow',
            category: 'itsm',
            badge: 'Enterprise ITSM',
            description: 'Automate HR case management and IT incidents in ServiceNow',
            authModes: [{ value: 'basic_auth', label: 'Instance Credentials / Token' }],
            fieldsByAuthMode: {
              basic_auth: [
                { key: 'target_resource', label: 'ServiceNow Instance URL *', placeholder: 'https://company.service-now.com', required: true },
                { key: 'username', label: 'Integration Username *', placeholder: 'svc_hr_agent', required: true },
                { key: 'secret', label: 'Password / API Secret *', placeholder: '••••••••', type: 'password', required: true },
              ],
            },
          },
          {
            id: 'freshservice',
            name: 'Freshservice',
            category: 'itsm',
            badge: 'ITSM / Helpdesk',
            description: 'Log and resolve employee service desk tickets in Freshservice',
            authModes: [{ value: 'api_key', label: 'Freshservice API Key' }],
            fieldsByAuthMode: {
              api_key: [
                { key: 'target_resource', label: 'Freshservice Domain URL *', placeholder: 'https://company.freshservice.com', required: true },
                { key: 'secret', label: 'Freshservice API Key *', placeholder: '••••••••', type: 'password', required: true },
              ],
            },
          },
          {
            id: 'zendesk',
            name: 'Zendesk',
            category: 'itsm',
            badge: 'Support / ITSM',
            description: 'Create and sync employee HR & IT support tickets in Zendesk',
            authModes: [{ value: 'api_token', label: 'Zendesk API Token' }],
            fieldsByAuthMode: {
              api_token: [
                { key: 'target_resource', label: 'Zendesk Subdomain URL *', placeholder: 'https://company.zendesk.com', required: true },
                { key: 'email', label: 'Zendesk Agent Email *', placeholder: 'admin@company.com', required: true },
                { key: 'secret', label: 'Zendesk API Token *', placeholder: '••••••••', type: 'password', required: true },
              ],
            },
          },
          {
            id: 'freshdesk',
            name: 'Freshdesk',
            category: 'itsm',
            badge: 'Helpdesk',
            description: 'Automate employee support ticket creation and updates in Freshdesk',
            authModes: [{ value: 'api_key', label: 'Freshdesk API Key' }],
            fieldsByAuthMode: {
              api_key: [
                { key: 'target_resource', label: 'Freshdesk Domain URL *', placeholder: 'https://company.freshdesk.com', required: true },
                { key: 'secret', label: 'Freshdesk API Key *', placeholder: '••••••••', type: 'password', required: true },
              ],
            },
          },
        ],
      },
      {
        title: '2. HRMS Portals',
        subtitle: 'Connect employee leave, attendance, and payroll directories',
        providers: [
          {
            id: 'greythr',
            name: 'greytHR',
            category: 'hrms',
            badge: 'HRMS & Payroll',
            description: 'Sync employee profiles, leave balances, and payroll queries from greytHR',
            authModes: [{ value: 'api_key', label: 'greytHR API Key' }],
            fieldsByAuthMode: {
              api_key: [
                { key: 'target_resource', label: 'greytHR Portal / API URL *', placeholder: 'https://company.greythr.com', required: true },
                { key: 'secret', label: 'greytHR API Key / Access Token *', placeholder: '••••••••', type: 'password', required: true },
              ],
            },
          },
          {
            id: 'zoho_people',
            name: 'Zoho People',
            category: 'hrms',
            badge: 'HRMS Portal',
            description: 'Fetch leave, attendance, and org-chart data from Zoho People',
            authModes: [{ value: 'oauth2', label: 'Zoho OAuth / Auth Token' }],
            fieldsByAuthMode: {
              oauth2: [
                { key: 'target_resource', label: 'Zoho People Domain *', placeholder: 'https://people.zoho.com', required: true },
                { key: 'clientId', label: 'Zoho Client ID (Optional)', placeholder: '1000.XXXX', required: false },
                { key: 'secret', label: 'Zoho Auth / Refresh Token *', placeholder: '1000.xxxx...', type: 'password', required: true },
              ],
            },
          },
          {
            id: 'bamboohr',
            name: 'BambooHR',
            category: 'hrms',
            badge: 'HRIS / Leave',
            description: 'Sync employee directory, time-off balances, and org roles from BambooHR',
            authModes: [{ value: 'api_key', label: 'BambooHR API Key' }],
            fieldsByAuthMode: {
              api_key: [
                { key: 'target_resource', label: 'BambooHR Subdomain *', placeholder: 'https://company.bamboohr.com', required: true },
                { key: 'secret', label: 'BambooHR API Key *', placeholder: '••••••••', type: 'password', required: true },
              ],
            },
          },
          {
            id: 'oracle_hcm',
            name: 'Oracle HCM Cloud',
            category: 'hrms',
            badge: 'Enterprise HCM',
            description: 'Connect Oracle Fusion Cloud HCM for workforce, absence, and payroll data',
            authModes: [{ value: 'basic_auth', label: 'REST API Credentials' }],
            fieldsByAuthMode: {
              basic_auth: [
                { key: 'target_resource', label: 'Oracle HCM Base URL *', placeholder: 'https://xxxx.fa.us2.oraclecloud.com', required: true },
                { key: 'username', label: 'Integration Username *', placeholder: 'hcm_integration', required: true },
                { key: 'secret', label: 'Password / OAuth Token *', placeholder: '••••••••', type: 'password', required: true },
              ],
            },
          },
          {
            id: 'sap_successfactors',
            name: 'SAP SuccessFactors',
            category: 'hrms',
            badge: 'Enterprise HCM',
            description: 'Integrate employee records and time-off policies from SAP SuccessFactors',
            authModes: [{ value: 'oauth2', label: 'OData API Credentials' }],
            fieldsByAuthMode: {
              oauth2: [
                { key: 'target_resource', label: 'SuccessFactors API URL *', placeholder: 'https://api.successfactors.com', required: true },
                { key: 'companyId', label: 'Company ID *', placeholder: 'COMPANY_ID', required: true },
                { key: 'username', label: 'API Username *', placeholder: 'sfapi_user', required: true },
                { key: 'secret', label: 'API Password / OAuth Secret *', placeholder: '••••••••', type: 'password', required: true },
              ],
            },
          },
          {
            id: 'workday',
            name: 'Workday',
            category: 'hrms',
            badge: 'Enterprise HCM',
            description: 'Connect Workday HCM for employee profiles, leave, and org hierarchy',
            authModes: [{ value: 'oauth2', label: 'Workday OAuth2 / ISU' }],
            fieldsByAuthMode: {
              oauth2: [
                { key: 'target_resource', label: 'Workday Tenant URL *', placeholder: 'https://wd2-impl-services1.workday.com', required: true },
                { key: 'tenantName', label: 'Workday Tenant Name *', placeholder: 'company_pt1', required: true },
                { key: 'clientId', label: 'API Client ID *', placeholder: 'xxxxxxxx', required: true },
                { key: 'secret', label: 'Client Secret / Refresh Token *', placeholder: '••••••••', type: 'password', required: true },
              ],
            },
          },
        ],
      },
    ],
  },
};

export default function ConnectorHubPage({ mode = 'source_drive' }) {
  const { user, listConnectors, saveConnector, deleteConnector, syncConnector, browseConnectorFiles, syncSelectedFiles, deployWorkspace, startGoogleOAuth, startMicrosoftOAuth, listSlackChannels, saveSlackChannel, listProviderModels, getTenantSettings, updateTenantBranding } = useAuth();
  const tenantId = Number(user?.tenant_id || 1);
  const companyName = user?.company_name || 'TechyGeekHub';
  const cleanCompanyPrefix = companyName.trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  const catalog = PROVIDER_CATALOG[mode] || PROVIDER_CATALOG.source_drive;
  const HeaderIcon = catalog.icon;

  const allProviders = useMemo(() => {
    if (catalog.providers) return catalog.providers;
    return (catalog.sections || []).flatMap((s) => s.providers);
  }, [catalog]);

  const [allTenantConnectors, setAllTenantConnectors] = useState([]);
  const [connectors, setConnectors] = useState([]);
  const [n8nApiReady, setN8nApiReady] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployedResult, setDeployedResult] = useState(null);
  const [selectedProvider, setSelectedProvider] = useState(null);
  const [editingConnector, setEditingConnector] = useState(null);
  const [authMode, setAuthMode] = useState('');
  const [formValues, setFormValues] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [syncingId, setSyncingId] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Live Folder & File Picker Modal state (for Data Sources)
  const [filePickerConn, setFilePickerConn] = useState(null);
  const [filePickerItems, setFilePickerItems] = useState([]);
  const [filePickerFolderStack, setFilePickerFolderStack] = useState([]);
  const [filePickerSelected, setFilePickerSelected] = useState({});
  const [filePickerSearch, setFilePickerSearch] = useState('');
  const [isBrowsingFiles, setIsBrowsingFiles] = useState(false);
  const [isSyncingFiles, setIsSyncingFiles] = useState(false);
  const [filePickerError, setFilePickerError] = useState('');

  // Deployment Stack Selection Modal state
  const [isDeployModalOpen, setIsDeployModalOpen] = useState(false);
  const [slackChannels, setSlackChannels] = useState([]);
  const [isLoadingSlackChannels, setIsLoadingSlackChannels] = useState(false);
  const [slackChannelModalConn, setSlackChannelModalConn] = useState(null);
  const [slackSelectedChannel, setSlackSelectedChannel] = useState('');
  const [slackChannelError, setSlackChannelError] = useState('');
  const [isSavingSlackChannel, setIsSavingSlackChannel] = useState(false);
  const [liveModels, setLiveModels] = useState([]);
  const [isLoadingLiveModels, setIsLoadingLiveModels] = useState(false);
  const [llmRouting, setLlmRouting] = useState({
    primary_model: '',
    fallback_model: '',
    use_primary_as_fallback: false,
    saving: false,
  });
  const [deploySelection, setDeploySelection] = useState({
    source_drive: [],
    vector_db: null,
    llm: null,
    embedding: null,
    channel: [],
    itsm: null,
  });

  const connectedLlms = useMemo(
    () => allTenantConnectors.filter((c) => c.category === 'llm' && (c.target_resource || c.config_summary)),
    [allTenantConnectors]
  );

  useEffect(() => {
    if (mode !== 'ai_vector' || typeof getTenantSettings !== 'function') return;
    getTenantSettings(tenantId)
      .then((res) => {
        const t = res?.tenant || res;
        if (!t) return;
        setLlmRouting((prev) => ({
          ...prev,
          primary_model: t.primary_model || '',
          fallback_model: t.fallback_model || '',
          use_primary_as_fallback: Boolean(t.use_primary_as_fallback),
        }));
      })
      .catch(() => {});
  }, [mode, tenantId, getTenantSettings]);

  const handleSaveLlmRouting = async (patch) => {
    const next = { ...llmRouting, ...patch };
    if (next.use_primary_as_fallback) {
      next.fallback_model = next.primary_model;
    }
    setLlmRouting({ ...next, saving: true });
    try {
      await updateTenantBranding?.({
        id: tenantId,
        company_name: companyName,
        primary_model: next.primary_model,
        fallback_model: next.fallback_model,
        use_primary_as_fallback: next.use_primary_as_fallback,
      });
    } finally {
      setLlmRouting((prev) => ({ ...prev, saving: false }));
    }
  };

  const allowedCategories = useMemo(() => {
    if (mode === 'ai_vector') return new Set(['vector_db', 'llm', 'embedding']);
    if (mode === 'business_apps') return new Set(['itsm', 'hrms']);
    return new Set([mode]);
  }, [mode]);

  const readinessSteps = useMemo(() => {
    const has = (cat) => allTenantConnectors.some((c) => c.category === cat);
    return [
      { key: 'source_drive', label: 'Data Source', ready: has('source_drive') },
      { key: 'vector_db', label: 'Vector DB', ready: has('vector_db') },
      { key: 'llm', label: 'LLM Model', ready: has('llm') },
      { key: 'embedding', label: 'Embeddings', ready: has('embedding') },
      { key: 'channel', label: 'Channel', ready: has('channel') },
      { key: 'itsm', label: 'ITSM (Optional)', ready: has('itsm'), optional: true },
    ];
  }, [allTenantConnectors]);

  const readyCount = readinessSteps.filter((s) => s.ready).length;

  const loadConnectors = async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const res = await listConnectors(tenantId);
      const rows = Array.isArray(res?.connectors) ? res.connectors : [];
      setAllTenantConnectors(rows);
      setConnectors(rows.filter((c) => allowedCategories.has(c.category)));
      if (typeof res?.n8n_api_ready === 'boolean') {
        setN8nApiReady(res.n8n_api_ready);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load configured connectors.');
      setAllTenantConnectors([]);
      setConnectors([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenDeployModal = () => {
    const byCat = (cat) => allTenantConnectors.filter((c) => c.category === cat);
    setDeploySelection({
      source_drive: byCat('source_drive').map((c) => c.id),
      vector_db: byCat('vector_db')[0]?.id || null,
      llm: byCat('llm')[0]?.id || null,
      embedding: byCat('embedding')[0]?.id || null,
      channel: byCat('channel').map((c) => c.id),
      itsm: byCat('itsm')[0]?.id || null,
    });
    setErrorMessage('');
    setIsDeployModalOpen(true);
  };

  const handleToggleDeployMulti = (cat, id) => {
    setDeploySelection((prev) => {
      const list = Array.isArray(prev[cat]) ? prev[cat] : [];
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      return { ...prev, [cat]: next };
    });
  };

  const handleDeployWorkspace = async () => {
    if (isDeploying) return;
    const selectedIds = [
      ...(deploySelection.source_drive || []),
      deploySelection.vector_db,
      deploySelection.llm,
      deploySelection.embedding,
      ...(deploySelection.channel || []),
      deploySelection.itsm,
    ].filter(Boolean);

    if (selectedIds.length === 0) {
      setErrorMessage('Please select at least one configured connector to deploy.');
      return;
    }

    setIsDeploying(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const res = await deployWorkspace(tenantId, selectedIds);
      setIsDeployModalOpen(false);
      setDeployedResult(res);
      setSuccessMessage(res?.message || `Deployed AI workflows into ${companyName} workspace!`);
      await loadConnectors();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to deploy AI workspace workflows.');
    } finally {
      setIsDeploying(false);
    }
  };

  useEffect(() => {
    setSelectedProvider(null);
    setFormValues({});
    setErrorMessage('');
    setSuccessMessage('');
    loadConnectors();
  }, [mode, tenantId]);

  // Listen for Google & Microsoft OAuth2 popup completion
  useEffect(() => {
    const handleOAuthMessage = (event) => {
      if (event?.data?.type !== 'TGH_GOOGLE_OAUTH_DONE' && event?.data?.type !== 'TGH_MICROSOFT_OAUTH_DONE') return;
      const isMs = event.data.type === 'TGH_MICROSOFT_OAUTH_DONE';
      setIsSaving(false);
      if (event.data.success) {
        setSelectedProvider(null);
        setEditingConnector(null);
        setFormValues({});
        setSuccessMessage(`✓ ${event.data.message || (isMs ? 'Microsoft SharePoint authorized & verified!' : 'Google Drive authorized & verified!')}`);
        loadConnectors();
      } else {
        setErrorMessage(event.data.message || (isMs ? 'Microsoft SharePoint authorization failed.' : 'Google Drive authorization failed.'));
      }
    };
    window.addEventListener('message', handleOAuthMessage);
    return () => window.removeEventListener('message', handleOAuthMessage);
  }, [tenantId]);

  const handleMicrosoftOAuthSignIn = async () => {
    if (isSaving) return;
    setErrorMessage('');
    setSuccessMessage('');
    const isTeams = selectedProvider?.id === 'teams';
    const azureTenantId = formValues.azureTenantId || formValues.tenantId;
    if ((!isTeams && !formValues.subdomain) || !azureTenantId || !formValues.clientId || !formValues.clientSecret) {
      setErrorMessage(
        isTeams
          ? 'Please enter your Azure Tenant ID, Teams App Client ID, and Client Secret first.'
          : 'Please enter your SharePoint Subdomain, Azure Tenant ID, Microsoft Client ID, and Client Secret first.'
      );
      return;
    }
    setIsSaving(true);
    try {
      const res = await startMicrosoftOAuth({
        id: editingConnector?.id || undefined,
        tenant_id: tenantId,
        provider: selectedProvider?.id || 'sharepoint',
        folder_id: isTeams ? '' : (formValues.target_resource || 'root'),
        target_resource: formValues.target_resource || '',
        subdomain: formValues.subdomain || '',
        azure_tenant_id: azureTenantId || 'common',
        client_id: formValues.clientId,
        client_secret: formValues.clientSecret,
        scopes: isTeams
          ? (formValues.scopes || 'openid offline_access User.Read Chat.ReadWrite')
          : (formValues.scopes || `openid offline_access https://${String(formValues.subdomain || '').trim().split('.')[0]}.sharepoint.com/.default`),
        origin: window.location.origin,
      });
      const popup = window.open(res.authUrl, 'tgh_microsoft_oauth', 'width=560,height=700,scrollbars=yes');
      if (!popup) {
        setIsSaving(false);
        setErrorMessage('Popup was blocked by your browser. Please allow popups for this site and click Sign in with Microsoft again.');
        return;
      }
      popup.focus?.();
      const closeTimer = setInterval(() => {
        if (popup.closed) {
          clearInterval(closeTimer);
          setIsSaving(false);
        }
      }, 500);
    } catch (err) {
      setIsSaving(false);
      setErrorMessage(err.message || 'Failed to start Microsoft OAuth flow.');
    }
  };

  const handleGoogleOAuthSignIn = async () => {
    if (isSaving) return;
    setErrorMessage('');
    setSuccessMessage('');
    if (!formValues.clientId || !formValues.clientSecret) {
      setErrorMessage('Please enter your Google OAuth2 Client ID and Client Secret first.');
      return;
    }
    setIsSaving(true);
    try {
      const res = await startGoogleOAuth({
        id: editingConnector?.id || undefined,
        tenant_id: tenantId,
        folder_id: formValues.target_resource || '',
        client_id: formValues.clientId,
        client_secret: formValues.clientSecret,
        origin: window.location.origin,
      });
      const popup = window.open(res.authUrl, 'tgh_google_oauth', 'width=540,height=680,scrollbars=yes');
      if (!popup) {
        setIsSaving(false);
        setErrorMessage('Popup was blocked by your browser. Please allow popups for this site and try again.');
        return;
      }
      popup.focus?.();
      const closeTimer = setInterval(() => {
        if (popup.closed) {
          clearInterval(closeTimer);
          setIsSaving(false);
        }
      }, 500);
    } catch (err) {
      setIsSaving(false);
      setErrorMessage(err.message || 'Failed to initiate Google Sign-In.');
    }
  };

  const handleSelectProvider = (prov, existingConn = null) => {
    const defaultAuthMode = existingConn?.auth_mode || prov.authModes?.[0]?.value || 'api_key';
    const activeFields = prov.fieldsByAuthMode?.[defaultAuthMode] || prov.fields || [];
    const defaults = {};
    activeFields.forEach((f) => {
      if (f.type === 'select' && f.options?.length > 0) {
        defaults[f.key] = f.options[0].value;
      } else if (f.defaultValue !== undefined) {
        defaults[f.key] = f.defaultValue;
      }
    });
    if (existingConn?.target_resource) {
      defaults.target_resource = existingConn.target_resource;
    }
    setSelectedProvider(prov);
    setEditingConnector(existingConn);
    setAuthMode(defaultAuthMode);
    setFormValues(defaults);
    setSlackChannels([]);
    setLiveModels([]);
    setErrorMessage('');
    setSuccessMessage('');
  };

  const handleLoadLiveModels = async () => {
    if (!selectedProvider) return;
    const apiKey = String(formValues.secret || formValues.apiKey || '').trim();
    if (!apiKey) {
      setErrorMessage(`Please enter your ${selectedProvider.name} API Key first, then click Load Live Models.`);
      return;
    }
    setIsLoadingLiveModels(true);
    setErrorMessage('');
    try {
      const res = await listProviderModels(selectedProvider.id, apiKey);
      const list = Array.isArray(res?.models) ? res.models : [];
      if (list.length === 0) {
        setErrorMessage(`No models returned by ${selectedProvider.name}. Check API key permissions.`);
      } else {
        setLiveModels(list);
        setFormValues((prev) => ({
          ...prev,
          target_resource: list.some((m) => m.value === prev.target_resource) ? prev.target_resource : list[0].value,
        }));
      }
    } catch (err) {
      setErrorMessage(err.message || `Failed to load live models from ${selectedProvider.name}.`);
    } finally {
      setIsLoadingLiveModels(false);
    }
  };

  const handleOpenSlackChannelPicker = async (conn) => {
    setSlackChannelModalConn(conn);
    setSlackSelectedChannel(conn.target_resource || '');
    setSlackChannelError('');
    setSlackChannels([]);
    setIsLoadingSlackChannels(true);
    try {
      const res = await listSlackChannels(conn.id, tenantId);
      const list = Array.isArray(res?.channels) ? res.channels : [];
      setSlackChannels(list);
      if (list.length > 0 && !conn.target_resource) {
        setSlackSelectedChannel(`#${list[0].name}`);
      } else if (list.length === 0) {
        setSlackChannelError('No Slack channels found. Ensure your Slack Bot has channels:read / groups:read scope.');
      }
    } catch (err) {
      setSlackChannelError(err.message || 'Failed to load channels from Slack.');
    } finally {
      setIsLoadingSlackChannels(false);
    }
  };

  const handleSaveSlackChannel = async () => {
    if (!slackChannelModalConn || !slackSelectedChannel.trim() || isSavingSlackChannel) return;
    setIsSavingSlackChannel(true);
    setSlackChannelError('');
    try {
      const res = await saveSlackChannel(slackChannelModalConn.id, tenantId, slackSelectedChannel.trim());
      setSuccessMessage(`✓ ${res?.message || `Slack channel ${slackSelectedChannel.trim()} saved!`}`);
      setSlackChannelModalConn(null);
      await loadConnectors();
    } catch (err) {
      setSlackChannelError(err.message || 'Failed to save Slack channel.');
    } finally {
      setIsSavingSlackChannel(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!selectedProvider || isSaving) return;
    setIsSaving(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const { target_resource, ...credFields } = formValues;
      const res = await saveConnector({
        id: editingConnector?.id || undefined,
        tenant_id: tenantId,
        category: selectedProvider.category,
        provider: selectedProvider.id,
        auth_mode: authMode,
        target_resource: target_resource || '',
        config_summary: `${selectedProvider.name} (${authMode})`,
        credential_data: credFields,
      });

      setSuccessMessage(
        res?.message ||
        `✓ ${res?.connector?.credential_name || `${cleanCompanyPrefix}_${selectedProvider.id.toUpperCase()}`} configured and bound exclusively to ${companyName}!`
      );
      setSelectedProvider(null);
      setEditingConnector(null);
      setFormValues({});
      await loadConnectors();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save connector configuration.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDisconnect = async (conn) => {
    if (!confirm(`Disconnect ${conn.credential_name}? Its bound credentials will be removed.`)) return;
    try {
      await deleteConnector(conn.id, tenantId);
      setSuccessMessage(`✓ Disconnected ${conn.credential_name}.`);
      await loadConnectors();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to disconnect connector.');
    }
  };

  const handleSync = async (conn) => {
    setSyncingId(conn.id);
    setErrorMessage('');
    try {
      await syncConnector(conn.id, tenantId);
      setSuccessMessage(`✓ Synced ${conn.credential_name} successfully.`);
      await loadConnectors();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to sync connector.');
    } finally {
      setSyncingId(null);
    }
  };

  const handleOpenFilePicker = async (conn, folderId = '', breadcrumb = null) => {
    setFilePickerConn(conn);
    setFilePickerError('');
    setIsBrowsingFiles(true);
    setFilePickerSearch('');
    if (!folderId) {
      setFilePickerFolderStack([{ id: '', name: conn.provider === 'google_drive' ? 'Drive Root' : 'SharePoint Root' }]);
      const initialSelected = {};
      if (Array.isArray(conn.selected_files)) {
        conn.selected_files.forEach((f) => {
          if (f && f.id) initialSelected[f.id] = f;
        });
      }
      setFilePickerSelected(initialSelected);
    } else if (breadcrumb) {
      setFilePickerFolderStack((prev) => [...prev, breadcrumb]);
    }

    try {
      const res = await browseConnectorFiles(conn.id, tenantId, folderId);
      setFilePickerItems(res?.items || []);
    } catch (err) {
      setFilePickerItems([]);
      setFilePickerError(err.message || 'Unable to list files from this data source.');
    } finally {
      setIsBrowsingFiles(false);
    }
  };

  const handleNavigateBreadcrumb = async (idx) => {
    if (!filePickerConn) return;
    const target = filePickerFolderStack[idx];
    setFilePickerFolderStack((prev) => prev.slice(0, idx + 1));
    await handleOpenFilePicker(filePickerConn, target.id, null);
  };

  const handleToggleFileItem = (item) => {
    const activeCrumb = filePickerFolderStack[filePickerFolderStack.length - 1];
    const activeParentId = item.isFolder ? item.id : (activeCrumb?.id || 'root');
    const activeParentName = item.isFolder ? item.name : (activeCrumb?.name || '');
    setFilePickerSelected((prev) => {
      const next = { ...prev };
      if (next[item.id]) {
        delete next[item.id];
      } else {
        // Also remove any child items inside this folder if selecting/toggling the folder directly
        next[item.id] = {
          ...item,
          parentFolderId: activeParentId,
          parentFolderName: activeParentName,
        };
      }
      return next;
    });
  };

  const handleSyncSelectedFiles = async () => {
    const currentFolderId = filePickerFolderStack[filePickerFolderStack.length - 1]?.id || 'root';
    const selectedList = Object.values(filePickerSelected).map((f) => ({
      ...f,
      parentFolderId: f.parentFolderId || currentFolderId || 'root',
    }));
    if (!filePickerConn || selectedList.length === 0 || isSyncingFiles) return;
    setIsSyncingFiles(true);
    setFilePickerError('');
    try {
      const res = await syncSelectedFiles(filePickerConn.id, tenantId, selectedList);
      const savedFiles = Array.isArray(res?.selected_files) ? res.selected_files : selectedList;
      setConnectors((prev) =>
        prev.map((c) => (c.id === filePickerConn.id ? { ...c, selected_files: savedFiles } : c))
      );
      setAllTenantConnectors((prev) =>
        prev.map((c) => (c.id === filePickerConn.id ? { ...c, selected_files: savedFiles } : c))
      );
      setSuccessMessage(`✓ ${res?.message || `Selected ${selectedList.length} file(s) saved & bound to n8n!`}`);
      setFilePickerConn(null);
      await loadConnectors();
    } catch (err) {
      setFilePickerError(err.message || 'Failed to sync selected files.');
    } finally {
      setIsSyncingFiles(false);
    }
  };

  const renderProviderGrid = (providersList) => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {providersList.map((prov) => {
        const activeConn = connectors.find((c) => c.provider === prov.id);
        const isSelected = selectedProvider?.id === prov.id;
        return (
          <div
            key={prov.id}
            className={`group p-5 rounded-2xl border transition-all duration-200 flex flex-col justify-between bg-white dark:bg-slate-900/90 ${
              isSelected
                ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-md'
                : activeConn
                ? 'border-emerald-200/80 dark:border-emerald-500/25 shadow-sm hover:shadow-md'
                : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-sm hover:shadow-md'
            }`}
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="flex items-center gap-3">
                  <ProviderLogo providerId={prov.id} size={40} />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white tracking-tight">{prov.name}</h3>
                    <span className="inline-block mt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      {prov.badge}
                    </span>
                  </div>
                </div>
                {activeConn ? (
                  activeConn.status === 'connected' ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Connected
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      Pending Sync
                    </span>
                  )
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400">
                    Not Connected
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {prov.description}
              </p>
              <div className="mt-3 flex items-center justify-between text-[11px] font-mono text-slate-400 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                <span className="truncate">{cleanCompanyPrefix}_{prov.id.toUpperCase()}</span>
                {activeConn?.target_resource && (
                  <span className="text-[10px] text-slate-500 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded ml-2 truncate max-w-[120px]">
                    {activeConn.target_resource}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              {activeConn && (prov.id === 'google_drive' || prov.id === 'sharepoint') && (
                <button
                  type="button"
                  onClick={() => handleOpenFilePicker(activeConn)}
                  className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Browse &amp; Select Files</span>
                </button>
              )}
              {activeConn && prov.id === 'slack' && (
                <button
                  type="button"
                  onClick={() => handleOpenSlackChannelPicker(activeConn)}
                  className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{activeConn.target_resource ? `Channel: ${activeConn.target_resource}` : 'Select Slack Channel'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSelectProvider(prov, activeConn || null)}
                className={`w-full py-2 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  isSelected
                    ? 'bg-indigo-600 text-white'
                    : activeConn
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                    : 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 shadow-sm'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isSelected ? 'Configuring…' : activeConn ? `Reconfigure ${prov.name}` : `Connect ${prov.name}`}</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Enterprise Header + 5-Step Workspace Readiness & Deploy Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center shadow-sm shrink-0">
              <HeaderIcon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  {catalog.title}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {companyName}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {catalog.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={loadConnectors}
              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Refresh connections"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              disabled={isDeploying || readyCount === 0}
              onClick={handleOpenDeployModal}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 transition-all shadow-sm flex items-center gap-2 cursor-pointer"
              title="Deploy & activate all HR Companion workflows into your organization folder"
            >
              {isDeploying ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Deploying Workspace…</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5" />
                  <span>Deploy AI Workspace ({readyCount}/6)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* 6-Step Readiness Pipeline Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
          {readinessSteps.map((step, idx) => (
            <div
              key={step.key}
              className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between ${
                step.ready
                  ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                  : 'bg-slate-50 dark:bg-slate-950/50 border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              <span className="font-medium truncate">{idx + 1}. {step.label}</span>
              {step.ready ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-700 shrink-0" />
              )}
            </div>
          ))}
        </div>

        {deployedResult?.workflows?.length > 0 && (
          <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Active in Folder <code className="font-mono">{deployedResult.folderName}</code>:</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {deployedResult.workflows.map((wf) => (
                <span key={wf.id || wf.name} className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-emerald-500/20 font-mono text-[10px] text-slate-700 dark:text-slate-200">
                  {wf.name} {wf.active ? '● Live' : '○ Ready'}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Notices */}
      {!n8nApiReady && (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-3 text-amber-700 dark:text-amber-300 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <strong>Live Provisioning Inactive:</strong> Add <code className="font-mono font-bold">N8N_API_KEY</code> to your <code className="font-mono">.env</code> file (and restart the server) to automatically create credentials and workflows inside your n8n account.
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-start gap-3 text-rose-600 dark:text-rose-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{errorMessage}</div>
          <button onClick={() => setErrorMessage('')} className="text-slate-400 hover:text-slate-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-3 text-emerald-600 dark:text-emerald-400 text-xs">
          <Check className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{successMessage}</div>
          <button onClick={() => setSuccessMessage('')} className="text-slate-400 hover:text-slate-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Provider Cards */}
      {catalog.sections ? (
        <div className="space-y-6">
          {catalog.sections.map((section) => (
            <div key={section.heading} className="space-y-3">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-purple-500" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  {section.heading}
                </h3>
              </div>
              {section.heading === 'LLM Model Providers' && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Primary &amp; Fallback Model Routing
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Auto-synced to Workspace Settings. Select from your connected LLM providers below.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={llmRouting.saving}
                      onClick={() => handleSaveLlmRouting({ use_primary_as_fallback: !llmRouting.use_primary_as_fallback })}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <span
                        className={`w-8 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                          llmRouting.use_primary_as_fallback ? 'bg-indigo-600 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
                      </span>
                      <span>Use Primary Model as Fallback</span>
                    </button>
                  </div>

                  {connectedLlms.length === 0 ? (
                    <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                      Connect an LLM provider card below first to choose your Primary and Fallback models.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-1">
                          Primary LLM Model
                        </label>
                        <select
                          value={llmRouting.primary_model || ''}
                          onChange={(e) => handleSaveLlmRouting({ primary_model: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                        >
                          <option value="">Select connected Primary model...</option>
                          {connectedLlms.map((c) => {
                            const modelVal = c.target_resource || c.config_summary || c.provider;
                            return (
                              <option key={c.id} value={modelVal}>
                                {c.provider.toUpperCase()} — {modelVal}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-1">
                          Fallback LLM Model {llmRouting.use_primary_as_fallback ? '(Same as Primary)' : ''}
                        </label>
                        <select
                          value={llmRouting.use_primary_as_fallback ? (llmRouting.primary_model || '') : (llmRouting.fallback_model || '')}
                          disabled={llmRouting.use_primary_as_fallback}
                          onChange={(e) => handleSaveLlmRouting({ fallback_model: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:opacity-60"
                        >
                          <option value="">Select connected Fallback model...</option>
                          {connectedLlms.map((c) => {
                            const modelVal = c.target_resource || c.config_summary || c.provider;
                            return (
                              <option key={c.id} value={modelVal}>
                                {c.provider.toUpperCase()} — {modelVal}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {renderProviderGrid(section.providers)}
            </div>
          ))}
        </div>
      ) : (
        renderProviderGrid(allProviders)
      )}

      {/* Dynamic Credential Configuration Modal */}
      {selectedProvider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/20 backdrop-blur-sm animate-fadeIn">
          <form
            onSubmit={handleSave}
            autoComplete="off"
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="flex items-center gap-3">
                <ProviderLogo providerId={selectedProvider.id} size={34} />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {editingConnector ? `Reconfigure ${selectedProvider.name}` : `Configure ${selectedProvider.name}`}
                  </h3>
                  <p className="text-[11px] font-mono text-slate-400">
                    {cleanCompanyPrefix}_{selectedProvider.id.toUpperCase()}
                    {editingConnector?.n8n_credential_id ? ` • ID: ${editingConnector.n8n_credential_id}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProvider(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMessage && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-start gap-2.5 text-rose-600 dark:text-rose-400 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="flex-1 font-medium">{errorMessage}</div>
              </div>
            )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {selectedProvider.authModes?.length > 1 && (
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Authentication Mode
                </label>
                <select
                  value={authMode}
                  onChange={(e) => {
                    const nextMode = e.target.value;
                    setAuthMode(nextMode);
                    const nextFields = selectedProvider.fieldsByAuthMode?.[nextMode] || selectedProvider.fields || [];
                    const modeDefaults = {};
                    nextFields.forEach((f) => {
                      if (f.type === 'select' && f.options?.length > 0) {
                        modeDefaults[f.key] = f.options[0].value;
                      } else if (f.defaultValue !== undefined) {
                        modeDefaults[f.key] = f.defaultValue;
                      }
                    });
                    setFormValues((prev) => ({ ...modeDefaults, target_resource: prev.target_resource || '' }));
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                >
                  {selectedProvider.authModes.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>
            )}

            {(selectedProvider.fieldsByAuthMode?.[authMode] || selectedProvider.fields || []).map((field) => {
              const isModelSelect = field.type === 'select' && (selectedProvider.category === 'llm' || selectedProvider.category === 'embedding');
              const activeOptions = isModelSelect && liveModels.length > 0 ? liveModels : (field.options || []);
              return (
              <div key={field.key} className={field.type === 'password' || field.type === 'select' ? 'md:col-span-2' : ''}>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {field.label}
                  </label>
                  {isModelSelect && (
                    <button
                      type="button"
                      disabled={isLoadingLiveModels}
                      onClick={handleLoadLiveModels}
                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {isLoadingLiveModels ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                      <span>{isLoadingLiveModels ? 'Fetching...' : liveModels.length > 0 ? `Live (${liveModels.length}) • Refresh` : 'Load Live Models'}</span>
                    </button>
                  )}
                </div>
                {field.type === 'select' ? (
                  <div className="space-y-2">
                    <select
                      required={Boolean(field.required)}
                      value={
                        activeOptions.some((o) => o.value === formValues[field.key])
                          ? formValues[field.key]
                          : '__custom__'
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormValues((prev) => ({
                          ...prev,
                          [field.key]: val === '__custom__' ? '' : val,
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-mono"
                    >
                      {activeOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                      <option value="__custom__">Custom Model ID…</option>
                    </select>
                    {!activeOptions.some((o) => o.value === formValues[field.key]) && (
                      <input
                        type="text"
                        required={Boolean(field.required)}
                        placeholder="Enter custom model ID"
                        value={formValues[field.key] || ''}
                        onChange={(e) => setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-mono"
                      />
                    )}
                  </div>
                ) : (
                  <input
                    type={field.type || 'text'}
                    name={`conn_${selectedProvider.id}_${field.key}`}
                    autoComplete={field.type === 'password' ? 'new-password' : 'off'}
                    required={Boolean(field.required)}
                    placeholder={field.placeholder}
                    value={formValues[field.key] || ''}
                    onChange={(e) => setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-mono"
                  />
                )}
              </div>
              );
            })}
          </div>

          {selectedProvider.id === 'google_drive' && authMode === 'oauth2' && (
            <div className="p-3 rounded-xl bg-blue-500/5 border border-blue-500/20 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
              <div className="font-semibold text-blue-600 dark:text-blue-400">
                Authorized Redirect URI (add this in Google Cloud Console):
              </div>
              <code className="block font-mono text-[10px] bg-white dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 select-all">
                {typeof window !== 'undefined' ? `${getBackendOrigin() || window.location.origin}/api/oauth/google/callback` : '/api/oauth/google/callback'}
              </code>
            </div>
          )}

          {(selectedProvider.id === 'sharepoint' || selectedProvider.id === 'teams') && authMode === 'oauth2' && (
            <div className="p-3 rounded-xl bg-teal-500/5 border border-teal-500/20 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
              <div className="font-semibold text-teal-600 dark:text-teal-400">
                Authorized Redirect URI (add this in Azure App Registration → Authentication → Web):
              </div>
              <code className="block font-mono text-[10px] bg-white dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 select-all">
                {typeof window !== 'undefined' ? `${getBackendOrigin() || window.location.origin}/api/oauth/microsoft/callback` : '/api/oauth/microsoft/callback'}
              </code>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Bound exclusively to {companyName} workspace & isolated credentials</span>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsSaving(false);
                  setSelectedProvider(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              {selectedProvider.id === 'google_drive' && authMode === 'oauth2' ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleGoogleOAuthSignIn}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 disabled:opacity-50 flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Waiting for Google…</span>
                    </>
                  ) : (
                    <>
                      <ProviderLogo providerId="google_drive" size={16} />
                      <span>Sign in with Google & Verify</span>
                    </>
                  )}
                </button>
              ) : (selectedProvider.id === 'sharepoint' || selectedProvider.id === 'teams') && authMode === 'oauth2' ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleMicrosoftOAuthSignIn}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 disabled:opacity-50 flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Waiting for Microsoft…</span>
                    </>
                  ) : (
                    <>
                      <ProviderLogo providerId={selectedProvider.id} size={16} />
                      <span>Sign in with Microsoft & Verify</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Provisioning...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{editingConnector ? 'Update Connection' : 'Save & Connect'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
          </form>
        </div>
      )}

      {/* Active Tenant Connections Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-blue-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Active {companyName} Connections ({connectors.length})
            </h3>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4 font-bold">Credential Name</th>
                <th className="py-3 px-4 font-bold">Provider</th>
                <th className="py-3 px-4 font-bold">Target Resource / Model</th>
                <th className="py-3 px-4 font-bold">Status</th>
                <th className="py-3 px-4 font-bold">Last Sync</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                      <span>Loading connections...</span>
                    </div>
                  </td>
                </tr>
              ) : connectors.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No connectors configured yet for {companyName}. Select a provider card above to connect.
                  </td>
                </tr>
              ) : (
                connectors.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white">
                      <div className="flex items-center gap-2.5">
                        <ProviderLogo providerId={c.provider} size={26} />
                        <span>{c.credential_name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 uppercase text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      {c.provider.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                      {c.target_resource || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        c.status === 'connected'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                          : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                      }`}>
                        {c.status === 'connected' ? 'Connected' : 'Configured'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-400">
                      {c.last_synced_at ? new Date(c.last_synced_at).toLocaleString() : 'Not synced yet'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        {(c.provider === 'google_drive' || c.provider === 'sharepoint') && (
                          <button
                            type="button"
                            onClick={() => handleOpenFilePicker(c)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 transition-colors cursor-pointer flex items-center gap-1"
                            title="Browse folders and select specific files to index into Pinecone"
                          >
                            <FolderOpen className="w-3 h-3" />
                            <span>Select Files</span>
                          </button>
                        )}
                        {c.provider === 'slack' && (
                          <button
                            type="button"
                            onClick={() => handleOpenSlackChannelPicker(c)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 transition-colors cursor-pointer flex items-center gap-1"
                            title="Select Slack channel from your connected workspace"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>Select Channel</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={syncingId === c.id}
                          onClick={() => handleSync(c)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 transition-colors cursor-pointer flex items-center gap-1"
                          title="Sync / Test Connection"
                        >
                          <Zap className={`w-3 h-3 ${syncingId === c.id ? 'animate-spin' : ''}`} />
                          <span>Sync</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDisconnect(c)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Disconnect"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Folder & File Picker Modal for Data Sources */}
      {filePickerConn && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4 animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSyncingFiles) {
              setFilePickerConn(null);
            }
          }}
        >
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/40">
              <div className="flex items-center gap-3">
                <ProviderLogo providerId={filePickerConn.provider} size={36} />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Select Files to Index — {filePickerConn.credential_name}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Choose specific files from your connected source to send to n8n and store in Pinecone
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSyncingFiles && setFilePickerConn(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Breadcrumbs + Search */}
            <div className="px-6 py-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-slate-900">
              <div className="flex items-center gap-1 text-xs overflow-x-auto">
                {filePickerFolderStack.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleNavigateBreadcrumb(filePickerFolderStack.length - 2)}
                    className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="Go up one folder"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                )}
                {filePickerFolderStack.map((crumb, idx) => (
                  <React.Fragment key={`${crumb.id}_${idx}`}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                    <button
                      type="button"
                      onClick={() => handleNavigateBreadcrumb(idx)}
                      className={`px-2 py-0.5 rounded-md font-medium whitespace-nowrap cursor-pointer ${
                        idx === filePickerFolderStack.length - 1
                          ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-semibold'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
              <div className="relative sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filePickerSearch}
                  onChange={(e) => setFilePickerSearch(e.target.value)}
                  placeholder="Filter files..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
            </div>

            {/* File & Folder List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-1.5">
              {filePickerError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{filePickerError}</span>
                </div>
              )}

              {isBrowsingFiles ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
                  <span>Fetching folders and files from {filePickerConn.provider.replace('_', ' ')}...</span>
                </div>
              ) : (
                (() => {
                  const q = filePickerSearch.trim().toLowerCase();
                  const visible = filePickerItems.filter((it) => !q || it.name.toLowerCase().includes(q));
                  if (visible.length === 0) {
                    return (
                      <div className="py-12 text-center text-xs text-slate-400">
                        No files or folders found in this location.
                      </div>
                    );
                  }
                  return visible.map((item) => {
                    const isChecked = Boolean(filePickerSelected[item.id]);
                    const selectedInsideCount = item.isFolder
                      ? Object.values(filePickerSelected).filter((f) => f.parentFolderId === item.id).length
                      : 0;
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between px-3 py-2.5 rounded-xl border transition-colors ${
                          isChecked || selectedInsideCount > 0
                            ? 'bg-indigo-500/10 border-indigo-500/30'
                            : 'bg-slate-50/50 dark:bg-slate-950/40 border-slate-200/70 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked || selectedInsideCount > 0}
                            onChange={() => {
                              if (item.isFolder && selectedInsideCount > 0 && !isChecked) {
                                // Uncheck all selected files inside this folder
                                setFilePickerSelected((prev) => {
                                  const next = { ...prev };
                                  Object.keys(next).forEach((k) => {
                                    if (next[k]?.parentFolderId === item.id) delete next[k];
                                  });
                                  return next;
                                });
                              } else {
                                handleToggleFileItem(item);
                              }
                            }}
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                          />
                          {item.isFolder ? (
                            <button
                              type="button"
                              onClick={() => handleOpenFilePicker(filePickerConn, item.id, { id: item.id, name: item.name })}
                              className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer group"
                            >
                              <FolderOpen className="w-4 h-4 text-amber-500 shrink-0" />
                              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                                {item.name}
                              </span>
                            </button>
                          ) : (
                            <div
                              onClick={() => handleToggleFileItem(item)}
                              className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
                            >
                              <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                              <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                {item.name}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-400 ml-3">
                          {selectedInsideCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-semibold text-[10px]">
                              {selectedInsideCount} selected
                            </span>
                          )}
                          {item.size ? <span>{(item.size / 1024).toFixed(1)} KB</span> : null}
                          {item.isFolder && (
                            <button
                              type="button"
                              onClick={() => handleOpenFilePicker(filePickerConn, item.id, { id: item.id, name: item.name })}
                              className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                            >
                              Open
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  });
                })()
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/40">
              <div className="text-xs text-slate-500">
                <strong className="text-slate-800 dark:text-slate-200">{Object.keys(filePickerSelected).length}</strong> file(s) selected
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={isSyncingFiles}
                  onClick={() => setFilePickerConn(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSyncingFiles || Object.keys(filePickerSelected).length === 0}
                  onClick={handleSyncSelectedFiles}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {isSyncingFiles ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                  <span>{isSyncingFiles ? 'Sending to n8n...' : 'Sync Selected to Pinecone'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Deployment Stack Selection Modal */}
      {isDeployModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4 animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeploying) {
              setIsDeployModalOpen(false);
            }
          }}
        >
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/40">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Select Stack to Deploy — {companyName}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Choose which configured sources, vector DB, models, and channels to wire into your n8n workflows
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isDeploying && setIsDeployModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {errorMessage && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-start gap-2.5 text-rose-600 dark:text-rose-400 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="flex-1 font-medium">{errorMessage}</div>
                </div>
              )}
              {[
                { key: 'source_drive', title: '1. Data Sources (Select one or multiple)', multi: true },
                { key: 'vector_db', title: '2. Vector Database (Select one)', multi: false },
                { key: 'llm', title: '3. LLM Model (Select one)', multi: false },
                { key: 'embedding', title: '4. Embedding Model (Select one)', multi: false },
                { key: 'channel', title: '5. Messaging Channels (Select one or multiple)', multi: true },
                { key: 'itsm', title: '6. Ticketing & ITSM (Optional — uses template default if unselected)', multi: false, optional: true },
              ].map((group) => {
                const items = allTenantConnectors.filter((c) => c.category === group.key);
                return (
                  <div key={group.key} className="space-y-2">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      {group.title}
                    </div>
                    {items.length === 0 ? (
                      <div className="text-[11px] text-slate-400 italic px-3 py-2 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                        {group.optional
                          ? 'Optional — no ITSM connector configured. Template default credentials will be used.'
                          : 'No connector configured in this category yet.'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {group.optional && (
                          <label
                            className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                              !deploySelection[group.key]
                                ? 'bg-indigo-500/10 border-indigo-500/40 ring-1 ring-indigo-500/30'
                                : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`deploy_${group.key}`}
                              checked={!deploySelection[group.key]}
                              onChange={() => setDeploySelection((prev) => ({ ...prev, [group.key]: null }))}
                              className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                Use Template Default
                              </div>
                              <div className="text-[10px] text-slate-500">
                                Keep default template Jira credentials
                              </div>
                            </div>
                          </label>
                        )}
                        {items.map((conn) => {
                          const isChecked = group.multi
                            ? (deploySelection[group.key] || []).includes(conn.id)
                            : deploySelection[group.key] === conn.id;
                          return (
                            <label
                              key={conn.id}
                              className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                isChecked
                                  ? 'bg-indigo-500/10 border-indigo-500/40 ring-1 ring-indigo-500/30'
                                  : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <input
                                type={group.multi ? 'checkbox' : 'radio'}
                                name={`deploy_${group.key}`}
                                checked={isChecked}
                                onChange={() =>
                                  group.multi
                                    ? handleToggleDeployMulti(group.key, conn.id)
                                    : setDeploySelection((prev) => ({ ...prev, [group.key]: conn.id }))
                                }
                                className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                              />
                              <ProviderLogo providerId={conn.provider} size={28} />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {conn.credential_name}
                                </div>
                                <div className="text-[10px] text-slate-500 truncate">
                                  {conn.target_resource || conn.config_summary}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-6 py-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/40">
              <div className="text-[11px] text-slate-500">
                Only selected connectors will be bound into your {companyName} n8n workflows.
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={isDeploying}
                  onClick={() => setIsDeployModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeploying}
                  onClick={handleDeployWorkspace}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {isDeploying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                  <span>{isDeploying ? 'Deploying...' : 'Confirm & Deploy'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Post-Connect Slack Channel Picker Modal */}
      {slackChannelModalConn && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4 animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSavingSlackChannel) {
              setSlackChannelModalConn(null);
            }
          }}
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/40">
              <div className="flex items-center gap-3">
                <ProviderLogo providerId="slack" size={32} />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Select Slack Channel
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {slackChannelModalConn.credential_name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSavingSlackChannel && setSlackChannelModalConn(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {slackChannelError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{slackChannelError}</span>
                </div>
              )}

              {isLoadingSlackChannels ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
                  <span>Fetching live channels from Slack...</span>
                </div>
              ) : slackChannels.length > 0 ? (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                    Slack Channel *
                  </label>
                  <select
                    value={slackSelectedChannel}
                    onChange={(e) => setSlackSelectedChannel(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
                  >
                    {slackChannels.map((ch) => (
                      <option key={ch.id} value={`#${ch.name}`}>
                        #{ch.name} {ch.is_private ? '(Private)' : ''} — {ch.id}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                    Slack Channel Name *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. #hr-assistant"
                    value={slackSelectedChannel}
                    onChange={(e) => setSlackSelectedChannel(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
                  />
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-slate-950/40">
              <button
                type="button"
                disabled={isSavingSlackChannel}
                onClick={() => setSlackChannelModalConn(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingSlackChannel || !slackSelectedChannel.trim()}
                onClick={handleSaveSlackChannel}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isSavingSlackChannel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{isSavingSlackChannel ? 'Saving...' : 'Save Channel'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
