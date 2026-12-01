import { useCallback, useEffect, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { HomeDashboard } from './components/HomeDashboard';
import { NewProjectModal } from './components/NewProjectModal';
import { OfflineIndicator } from './components/PWAControls';
import {
  SettingsModal,
  StorageManagerModal,
  TutorialsModal,
} from './components/SettingsStorageModals';
import { OnboardingModal, SplashScreen } from './components/SplashAndOnboarding';
import { EditorWorkspace } from './components/EditorWorkspace';
import { getAppSettings, listProjects, saveAppSettings, saveProject } from './db/localDb';
import { AppSettings, createDefaultAppSettings, Project } from './types/project';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [projects, setProjects] = useState<Project[]>([]);
  const [settings, setSettings] = useState<AppSettings>(createDefaultAppSettings());
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [exportTarget, setExportTarget] = useState<Project | null>(null);
  const [showNewProject, setShowNewProject] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showStorage, setShowStorage] = useState(false);
  const [showTutorials, setShowTutorials] = useState(false);
  const [initialized, setInitialized] = useState(false);

  const refreshProjects = useCallback(async () => {
    const list = await listProjects();
    setProjects(list);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 650);
    Promise.all([listProjects(), getAppSettings()]).then(([projList, appSets]) => {
      setProjects(projList);
      setSettings(appSets);
      setInitialized(true);
    });
    return () => clearTimeout(timer);
  }, []);

  const handleCompleteOnboarding = async () => {
    const next = { ...settings, onboardingCompleted: true };
    setSettings(next);
    await saveAppSettings(next);
  };

  return (
    <>
      {showSplash && <SplashScreen onSkip={() => setShowSplash(false)} />}

      {initialized && !settings.onboardingCompleted && !showSplash && (
        <OnboardingModal onComplete={() => void handleCompleteOnboarding()} />
      )}

      {activeProject ? (
        <EditorWorkspace
          initialProject={activeProject}
          settings={settings}
          onBackToDashboard={() => {
            setActiveProject(null);
            void refreshProjects();
          }}
          onOpenExport={(proj) => setExportTarget(proj)}
          onOpenSettings={() => setShowSettings(true)}
          onProjectSaved={(proj) => {
            setActiveProject(proj);
            void refreshProjects();
          }}
        />
      ) : (
        <HomeDashboard
          projects={projects}
          settings={settings}
          onRefreshProjects={refreshProjects}
          onOpenProject={(proj) => setActiveProject(proj)}
          onExportProject={(proj) => setExportTarget(proj)}
          onNewProjectClick={() => setShowNewProject(true)}
          onOpenSettings={() => setShowSettings(true)}
          onOpenStorage={() => setShowStorage(true)}
          onOpenTutorials={() => setShowTutorials(true)}
        />
      )}

      {showNewProject && (
        <NewProjectModal
          settings={settings}
          onClose={() => setShowNewProject(false)}
          onCreated={(proj) => {
            setShowNewProject(false);
            void refreshProjects();
            setActiveProject(proj);
          }}
        />
      )}

      {exportTarget && (
        <ExportModal
          project={exportTarget}
          onUpdateExportSettings={(expSettings) => {
            const updated = { ...exportTarget, exportSettings: expSettings };
            setExportTarget(updated);
            if (activeProject?.projectId === updated.projectId) {
              setActiveProject(updated);
            }
            void saveProject(updated);
          }}
          onClose={() => setExportTarget(null)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onUpdate={(next) => setSettings(next)}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showStorage && (
        <StorageManagerModal
          onClose={() => setShowStorage(false)}
          onChanged={() => void refreshProjects()}
        />
      )}

      {showTutorials && <TutorialsModal onClose={() => setShowTutorials(false)} />}

      <OfflineIndicator />
    </>
  );
}
