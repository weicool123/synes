
import { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import { clearAllLocalData } from '../services/storageService';

export const useAuth = () => {
    const [user, setUser] = useState<any>(null);
    const [showAuthModal, setShowAuthModal] = useState(false);
    const [authModalMode, setAuthModalMode] = useState<'login' | 'signup' | 'forgot' | 'verify_old'>('login');

    useEffect(() => {
        supabase.auth.getSession().then(({ data: { session } }) => {
            setUser(session?.user ?? null);
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            setUser(session?.user ?? null);
        });

        return () => subscription.unsubscribe();
    }, []);

    const handleLogout = async () => {
        await supabase.auth.signOut();
        
        // 1. Clear Local Storage (Projects, Settings, Current Project)
        // Note: We keep 'synes_remember_email' if user checked 'Remember Me' in AuthModal, 
        // as that is a convenience feature for the login form, independent of the data security of the session.
        localStorage.removeItem('projectsList');
        localStorage.removeItem('currentProject');
        localStorage.removeItem('appSettings'); // Clear API keys stored in settings
        
        // 2. Clear IndexedDB (Project Data, Assets, Cached Files)
        try {
            await clearAllLocalData();
        } catch (e) {
            console.error("Failed to clear local data during logout:", e);
        }
        
        // 3. Force Reload to reset all React state (Context, Hooks, etc.)
        window.location.reload();
    };

    const openLogin = () => {
        setAuthModalMode('login');
        setShowAuthModal(true);
    };

    return {
        user,
        showAuthModal,
        setShowAuthModal,
        authModalMode,
        setAuthModalMode,
        handleLogout,
        openLogin
    };
};
