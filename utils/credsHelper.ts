
import { AppSettings, ProviderCredentials } from '../types';

export const getCreds = (
    appSettings: AppSettings, 
    provider: string, 
    type: 'script' | 'image' | 'video' | 'upload'
): ProviderCredentials & { isZhenzhen?: boolean; isZhenzhenImageGen?: boolean; isZhenzhenImageEdit?: boolean } => {
    if (provider === 'local-comfy') {
        return { apiKey: '', baseUrl: appSettings.comfyUiUrl };
    }

    if (provider === 'custom') {
        if (type === 'script') return appSettings.providers.customScript || appSettings.providers.custom;
        if (type === 'image') return appSettings.providers.customImage || appSettings.providers.custom;
        if (type === 'video') return appSettings.providers.customVideo || appSettings.providers.custom;
        if (type === 'upload') return appSettings.providers.customUpload || appSettings.providers.custom;
    }
    return appSettings.providers[provider as keyof typeof appSettings.providers] || { apiKey: '', baseUrl: '' };
};

export const sanitizeModel = (provider: string, modelName: string, type: 'script' | 'image' | 'video') => {
    return modelName;
};
