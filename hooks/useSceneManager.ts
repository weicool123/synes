
import { useState, useCallback } from 'react';
import { Scene, StoryContext, Character, SceneLocation, SceneStatus, CharacterHistoryItem, LocationHistoryItem, ProjectSettings } from '../types';

const DEFAULT_CONTEXT: StoryContext = { globalSetting: '', characters: [], locations: [], removedLocations: [] };

export const useSceneManager = (defaultDuration: number) => {
    const [scenes, setScenes] = useState<Scene[]>([]);
    const [storyContext, setStoryContext] = useState<StoryContext>(DEFAULT_CONTEXT);
    
    // UI Selection State
    const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
    const [centerStageMode, setCenterStageMode] = useState<'scene' | 'character' | 'location'>('scene');
    const [activeCharacterId, setActiveCharacterId] = useState<string | null>(null);
    const [activeLocationId, setActiveLocationId] = useState<string | null>(null);
    const [characterModeTab, setCharacterModeTab] = useState<'image' | 'cameo'>('image');

    const activeScene = scenes.find(s => s.id === activeSceneId);
    const activeCharacter = storyContext.characters.find(c => c.id === activeCharacterId);
    const activeLocation = storyContext.locations?.find(l => l.id === activeLocationId);

    // Selection Handlers
    const handleSelectScene = (sceneId: string) => {
        setActiveSceneId(sceneId);
        setCenterStageMode('scene');
        setActiveCharacterId(null);
        setActiveLocationId(null);
    };

    const handleSelectCharacter = (charId: string, tab?: 'image' | 'cameo') => {
        setActiveCharacterId(charId);
        setCenterStageMode('character');
        if (tab) setCharacterModeTab(tab);
        setActiveSceneId(null);
        setActiveLocationId(null);
    };

    const handleSelectLocation = (locationId: string) => {
        setActiveLocationId(locationId);
        setCenterStageMode('location');
        setActiveCharacterId(null);
        setActiveSceneId(null);
    };

    // Scene Operations
    const handleUpdateScene = (sceneId: string, updates: Partial<Scene>) => {
        setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, ...updates } : s));
    };

    const handleUpdateScenes = (updatedScenes: Scene[]) => {
        setScenes(updatedScenes);
    };

    const handleAddBlankScene = () => {
        const newScene: Scene = {
            id: `scene-${Date.now()}-${scenes.length}`,
            index: scenes.length,
            scriptText: 'New Shot',
            visualPrompt: '',
            duration: defaultDuration,
            status: SceneStatus.IDLE,
            locationIds: []
        };
        setScenes(prev => [...prev, newScene]);
        handleSelectScene(newScene.id);
    };

    const handleDeleteScene = () => {
        if (activeSceneId) {
            const newScenes = scenes.filter(s => s.id !== activeSceneId).map((s, i) => ({ ...s, index: i }));
            setScenes(newScenes);
            setActiveSceneId(newScenes.length > 0 ? newScenes[0].id : null);
        }
    };

    const handleDuplicateScene = () => {
        if (!activeSceneId) return;
        const idx = scenes.findIndex(s => s.id === activeSceneId);
        const newScene = { ...scenes[idx], id: `scene-${Date.now()}-${idx + 1}`, index: idx + 1, status: SceneStatus.IDLE, videoUrl: undefined };
        const newScenes = [...scenes];
        newScenes.splice(idx + 1, 0, newScene);
        setScenes(newScenes.map((s, i) => ({ ...s, index: i })));
        handleSelectScene(newScene.id);
    };

    const handleReorderScenes = (from: number, to: number) => {
        const updated = [...scenes];
        const [moved] = updated.splice(from, 1);
        updated.splice(to, 0, moved);
        setScenes(updated.map((s, i) => ({ ...s, index: i })));
    };

    // Character/Location Operations
    const handleUpdateCharacter = (charId: string, updates: any) => {
        setStoryContext(prev => ({
            ...prev,
            characters: prev.characters.map(c => c.id === charId ? { ...c, ...updates } : c)
        }));
    };

    const handleUpdateLocation = (locationId: string, updates: any) => {
        setStoryContext(prev => ({
            ...prev,
            locations: (prev.locations || []).map(l => l.id === locationId ? { ...l, ...updates } : l)
        }));
    };

    const handleDeleteCharacter = useCallback((charId: string) => {
        if (activeCharacterId === charId) setActiveCharacterId(null);
        setStoryContext(prev => ({
            ...prev,
            characters: prev.characters.filter(c => c.id !== charId)
        }));
    }, [activeCharacterId]);

    const handleDeleteLocation = (locationId: string) => {
        if (activeLocationId === locationId) {
            setActiveLocationId(null);
            setCenterStageMode('scene');
        }
        const loc = storyContext.locations?.find(l => l.id === locationId);
        setStoryContext(prev => ({
            ...prev,
            locations: (prev.locations || []).filter(l => l.id !== locationId),
            removedLocations: loc ? [...(prev.removedLocations || []), { id: loc.id, name: loc.name }] : prev.removedLocations
        }));
    };

    const handleSelectCharacterHistory = (charId: string, historyItem: CharacterHistoryItem) => {
        setStoryContext(prev => ({
            ...prev,
            characters: prev.characters.map(c => c.id === charId ? { ...c, imageUrl: historyItem.imageUrl } : c)
        }));
    };

    const handleSelectLocationHistory = (locationId: string, historyItem: LocationHistoryItem) => {
        setStoryContext(prev => ({
            ...prev,
            locations: (prev.locations || []).map(l => l.id === locationId ? { ...l, imageUrl: historyItem.imageUrl } : l)
        }));
    };

    return {
        scenes, setScenes,
        storyContext, setStoryContext,
        activeSceneId, setActiveSceneId,
        activeCharacterId, setActiveCharacterId,
        activeLocationId, setActiveLocationId,
        centerStageMode, setCenterStageMode,
        characterModeTab, setCharacterModeTab,
        activeScene, activeCharacter, activeLocation,
        
        handleSelectScene,
        handleSelectCharacter,
        handleSelectLocation,
        
        handleUpdateScene,
        handleUpdateScenes,
        handleAddBlankScene,
        handleDeleteScene,
        handleDuplicateScene,
        handleReorderScenes,
        
        handleUpdateCharacter,
        handleUpdateLocation,
        handleDeleteCharacter,
        handleDeleteLocation,
        
        handleSelectCharacterHistory,
        handleSelectLocationHistory
    };
};
