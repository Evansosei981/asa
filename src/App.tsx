import { useCallback, useState } from 'react';
import { Header, type AppRoute } from './components/Header';
import { Footer } from './components/Footer';
import { LandingView } from './components/LandingView';
import { ChatView } from './components/ChatView';
import { ArchitectureView } from './components/ArchitectureView';
import { ResearcherView } from './components/ResearcherView';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('overview');
  const [chatDraft, setChatDraft] = useState<string | undefined>(undefined);
  // Researcher Bearer token lives strictly in memory (never localStorage/sessionStorage).
  const [researcherToken, setResearcherToken] = useState<string | null>(null);

  const handleNavigate = useCallback((next: AppRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleStartChat = useCallback((prefill?: string) => {
    setChatDraft(prefill);
    setRoute('chat');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleDraftConsumed = useCallback(() => {
    setChatDraft(undefined);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)] text-[var(--color-ink)]">
      <Header activeRoute={route} onNavigate={handleNavigate} />

      <div className="flex-1">
        {route === 'overview' && (
          <LandingView onStartChat={handleStartChat} onNavigate={handleNavigate} />
        )}
        {route === 'chat' && (
          <ChatView
            initialDraft={chatDraft}
            onDraftConsumed={handleDraftConsumed}
            researcherToken={researcherToken}
          />
        )}
        {route === 'architecture' && <ArchitectureView onNavigate={handleNavigate} />}
        {route === 'researcher' && (
          <ResearcherView token={researcherToken} onTokenChange={setResearcherToken} />
        )}
      </div>

      <Footer onNavigate={handleNavigate} />
    </div>
  );
}
