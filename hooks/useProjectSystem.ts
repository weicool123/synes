
import { useState, useEffect, useCallback } from 'react';
import { ProjectMetadata, AppSettings, DEFAULT_APP_SETTINGS, ProjectSettings, DEFAULT_SETTINGS } from '../types';
import { initDB, loadProjectFromDB, deleteProjectFromDB, updateProjectTitleInDB } from '../services/storageService';

const MOCK_PROJECTS_INIT: ProjectMetadata[] = [];

export const useProjectSystem = () => {
    const [projects, setProjects] = useState<ProjectMetadata[]>(MOCK_PROJECTS_INIT);
    const [currentProject, setCurrentProject] = useState<ProjectMetadata | null>(null);
    const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
    const [settings, setSettings] = useState<ProjectSettings>(DEFAULT_SETTINGS);
    
    // View state controlled by project selection
    const [view, setView] = useState<'dashboard' | 'editor'>('dashboard');
    const [projectMode, setProjectMode] = useState<'storyboard' | 'sequencer'>('storyboard');

    // Initialization
    useEffect(() => {
        const init = async () => {
            try {
                await initDB();
                const savedAppSettings = localStorage.getItem('appSettings');
                const savedProjectsList = localStorage.getItem('projectsList');
                const savedCurrentProject = localStorage.getItem('currentProject');

                if (savedAppSettings) {
                    const parsed = JSON.parse(savedAppSettings);
                    // Merge logic to handle migrations (simplified for hook)
                    const mergedSettings: AppSettings = {
                        ...DEFAULT_APP_SETTINGS,
                        ...parsed,
                        providers: {
                            ...DEFAULT_APP_SETTINGS.providers,
                            ...(parsed.providers || {}),
                            customScript: { ...DEFAULT_APP_SETTINGS.providers.customScript, ...(parsed.providers?.customScript || {}) },
                            customImage: { ...DEFAULT_APP_SETTINGS.providers.customImage, ...(parsed.providers?.customImage || {}) },
                            customVideo: { ...DEFAULT_APP_SETTINGS.providers.customVideo, ...(parsed.providers?.customVideo || {}) },
                            customUpload: { ...DEFAULT_APP_SETTINGS.providers.customUpload, ...(parsed.providers?.customUpload || {}) },
                        }
                    };
                    // Ensure deep merge for nested configs
                    if(parsed.scriptConfig) mergedSettings.scriptConfig = { ...DEFAULT_APP_SETTINGS.scriptConfig, ...parsed.scriptConfig };
                    if(parsed.imageGenConfig) mergedSettings.imageGenConfig = { ...DEFAULT_APP_SETTINGS.imageGenConfig, ...parsed.imageGenConfig };
                    if(parsed.imageEditConfig) mergedSettings.imageEditConfig = { ...DEFAULT_APP_SETTINGS.imageEditConfig, ...parsed.imageEditConfig };
                    if(parsed.videoGenConfig) mergedSettings.videoGenConfig = { ...DEFAULT_APP_SETTINGS.videoGenConfig, ...parsed.videoGenConfig };
                    if(parsed.uploadConfig) mergedSettings.uploadConfig = { ...DEFAULT_APP_SETTINGS.uploadConfig, ...parsed.uploadConfig };
                    
                    // Force R2
                    mergedSettings.uploadConfig.provider = 'cloudflare-r2';
                    setAppSettings(mergedSettings);
                }
                if (savedProjectsList) {
                    setProjects(JSON.parse(savedProjectsList));
                }
                if (savedCurrentProject) {
                    // Logic to load current project content is handled by the consumer of this hook (App.tsx or SceneManager)
                    // Here we just set the metadata
                    setCurrentProject(JSON.parse(savedCurrentProject));
                }
            } catch (e) {
                console.error("Initialization failed", e);
            }
        };
        init();
    }, []);

    const handleDeleteProject = async (projectId: string) => {
        setProjects(prev => prev.filter(p => p.id !== projectId));
        // This will now trigger cloud deletion as well
        await deleteProjectFromDB(projectId);
        
        if (currentProject?.id === projectId) {
            setCurrentProject(null);
            setSettings(DEFAULT_SETTINGS);
            localStorage.removeItem('currentProject');
        }
    };

    const handleRenameProject = async (projectId: string, newName: string) => {
        // 1. Update State
        setProjects(prev => prev.map(p => p.id === projectId ? { ...p, title: newName, lastModified: 'Just now' } : p));
        if (currentProject && currentProject.id === projectId) {
            setCurrentProject({ ...currentProject, title: newName });
        }
        
        // 2. Persist to Local DB & Sync Cloud Metadata
        await updateProjectTitleInDB(projectId, newName);
    };

    const handleGoHome = () => {
        setView('dashboard');
        // Do NOT nullify currentProject here. Keep it in state so background tasks/status bar 
        // can continue to reference the active project metadata while on Dashboard.
        // We only remove from localStorage so a refresh will land on Dashboard cleanly.
        localStorage.removeItem('currentProject');
    };

    return {
        projects, setProjects,
        currentProject, setCurrentProject,
        appSettings, setAppSettings,
        settings, setSettings,
        view, setView,
        projectMode, setProjectMode,
        handleDeleteProject,
        handleRenameProject,
        handleGoHome
    };
};
