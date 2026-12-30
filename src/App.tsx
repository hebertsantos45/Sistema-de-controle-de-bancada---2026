import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Boxes,
  FileText,
  History,
  Laptop,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorCog,
  Search,
  Settings,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch, setApiToken } from './api';
import { DashboardView } from './components/DashboardView';
import { EquipmentDetailModal } from './components/EquipmentDetailModal';
import { EquipmentsView } from './components/EquipmentsView';
import { HistoryView } from './components/HistoryView';
import { InventoryView } from './components/InventoryView';
import { LoginView } from './components/LoginView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { GradientBackground } from './components/ui/dark-gradient-background';
import { UsersView } from './components/UsersView';
import { WorkbenchesView } from './components/WorkbenchesView';
import type { Equipment, NavTab, User, Workbench } from './types';

export default function App() {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Shared state
  const [workbenches, setWorkbenches] = useState<Workbench[]>([]);
  const [selectedWorkbenchId, setSelectedWorkbenchId] = useState<number | null>(null);
  const [activeEquipmentId, setActiveEquipmentId] = useState<number | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Global search
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalResults, setGlobalResults] = useState<Equipment[]>([]);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    apiFetch<{ needsSetup: boolean }>('/api/auth/status')
      .then((res) => {
        setNeedsSetup(res.needsSetup);
      })
      .catch(() => {})
      .finally(() => setCheckingStatus(false));
  }, []);

  const loadWorkbenches = useCallback(async () => {
    if (!currentUser) return;
    try {
      const res = await apiFetch<{ workbenches: Workbench[] }>('/api/workbenches');
      setWorkbenches(res.workbenches);
    } catch {
      // ignore
    }
  }, [currentUser]);

  useEffect(() => {
    loadWorkbenches();
  }, [loadWorkbenches, refreshTrigger]);

  // Global search effect
  useEffect(() => {
    const q = globalQuery.trim();
    if (!currentUser || q.length < 2) {
      setGlobalResults([]);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<{ equipments: Equipment[] }>(`/api/equipments?q=${encodeURIComponent(q)}`)
        .then((res) => {
          setGlobalResults(res.equipments.slice(0, 8));
          setGlobalSearchOpen(true);
        })
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [globalQuery, currentUser]);

  // Close search dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setGlobalSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleAuthenticated(user: User, token: string) {
    setApiToken(token);
    setCurrentUser(user);
    setNeedsSetup(false);
    setActiveTab(user.perfil === 'Técnico' ? 'bancadas' : 'dashboard');
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setApiToken(null);
    setCurrentUser(null);
    setSelectedWorkbenchId(null);
    setActiveEquipmentId(null);
    setGlobalQuery('');
  }

  function triggerGlobalRefresh() {
    setRefreshTrigger((n) => n + 1);
  }

  if (checkingStatus) {
    return (
      <GradientBackground className="flex items-center justify-center">
        <div className="min-h-screen flex items-center justify-center text-sm text-cyan-100">
          Inicializando BancadaTech...
        </div>
      </GradientBackground>
    );
  }

  if (!currentUser) {
    return (
      <LoginView
        needsSetup={needsSetup}
        onAuthenticated={handleAuthenticated}
        onSetupCompleted={handleAuthenticated}
      />
    );
  }

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    roles: Array<User['perfil']>;
  }> = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      roles: ['Administrador', 'Gerente'],
    },
    {
      id: 'bancadas',
      label: 'Bancadas',
      icon: Wrench,
      roles: ['Administrador', 'Gerente', 'Técnico'],
    },
    {
      id: 'equipamentos',
      label: 'Equipamentos',
      icon: Laptop,
      roles: ['Administrador', 'Gerente', 'Técnico'],
    },
    {
      id: 'estoque',
      label: 'Estoque',
      icon: Boxes,
      roles: ['Administrador', 'Gerente', 'Técnico'],
    },
    {
      id: 'historico',
      label: 'Histórico',
      icon: History,
      roles: ['Administrador', 'Gerente', 'Técnico'],
    },
    {
      id: 'relatorios',
      label: 'Relatórios',
      icon: FileText,
      roles: ['Administrador', 'Gerente'],
    },
    {
      id: 'usuarios',
      label: 'Usuários',
      icon: Users,
      roles: ['Administrador'],
    },
    {
      id: 'configuracoes',
      label: 'Configurações',
      icon: Settings,
      roles: ['Administrador', 'Gerente', 'Técnico'],
    },
  ];

  const allowedNavItems = navItems.filter((item) => item.roles.includes(currentUser.perfil));
  const effectiveTab = allowedNavItems.some((i) => i.id === activeTab)
    ? activeTab
    : allowedNavItems[0].id;

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-[#09303B] text-white shrink-0 no-print">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-white/10">
          <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
            <MonitorCog className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-base font-bold tracking-tight truncate">BancadaTech</div>
            <div className="text-[11px] text-cyan-200 truncate">Controle de Bancadas</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {allowedNavItems.map((item) => {
            const Icon = item.icon;
            const active = effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'bancadas') setSelectedWorkbenchId(null);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0E7490] text-white'
                    : 'text-cyan-100/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-xs">
          <div className="font-semibold text-white truncate">{currentUser.nome_completo}</div>
          <div className="text-cyan-200 mt-0.5 flex items-center justify-between">
            <span>{currentUser.perfil}</span>
            <span className="font-mono">{currentUser.matricula}</span>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-[#09303B] text-white flex flex-col h-full">
            <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
              <span className="font-display text-base font-bold">BancadaTech</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-cyan-100 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {allowedNavItems.map((item) => {
                const Icon = item.icon;
                const active = effectiveTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                      if (item.id !== 'bancadas') setSelectedWorkbenchId(null);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active ? 'bg-[#0E7490] text-white' : 'text-cyan-100 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Global Search */}
            <div ref={searchRef} className="relative flex-1 max-w-xl">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalQuery}
                onFocus={() => {
                  if (globalResults.length > 0) setGlobalSearchOpen(true);
                }}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Pesquisa global: patrimônio, série, descrição, unidade, bancada ou técnico..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0E7490] focus:border-[#0E7490]"
              />

              {globalSearchOpen && globalQuery.trim().length >= 2 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40 max-h-96 overflow-y-auto">
                  {globalResults.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 text-center">
                      Nenhum equipamento encontrado para "{globalQuery}".
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {globalResults.map((eq) => (
                        <button
                          key={eq.id}
                          type="button"
                          onClick={() => {
                            setActiveEquipmentId(eq.id);
                            setGlobalSearchOpen(false);
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-900 truncate">
                              <span className="font-mono font-semibold text-[#0F4C5C] mr-2">
                                {eq.codigo}
                              </span>
                              {eq.tipo_item} · {eq.descricao}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                              Patrimônio: {eq.patrimonio || '—'} · Série: {eq.numero_serie || '—'} ·{' '}
                              {eq.unidade_origem} · {eq.bancada_nome || '—'}
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              eq.status_geral === 'liberado' ? 'text-emerald-700' : 'text-[#0F4C5C]'
                            }`}
                          >
                            {eq.situacao_atual}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600">
              <BarChart3 className="w-3.5 h-3.5 text-[#0F4C5C]" />
              <span className="font-medium text-slate-900 whitespace-nowrap">
                {currentUser.nome_completo}
              </span>
              <span className="text-slate-300">|</span>
              <span className="whitespace-nowrap">{currentUser.perfil}</span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {effectiveTab === 'dashboard' && (
            <DashboardView
              key={`dash-${refreshTrigger}`}
              onOpenEquipment={(id) => setActiveEquipmentId(id)}
              onOpenWorkbench={(wbId) => {
                setSelectedWorkbenchId(wbId);
                setActiveTab('bancadas');
              }}
              onOpenInventory={() => setActiveTab('estoque')}
            />
          )}

          {effectiveTab === 'bancadas' && (
            <WorkbenchesView
              currentUser={currentUser}
              selectedWorkbenchId={selectedWorkbenchId}
              onSelectWorkbench={setSelectedWorkbenchId}
              onOpenEquipment={(id) => setActiveEquipmentId(id)}
              workbenchesVersion={refreshTrigger}
              onWorkbenchesChanged={triggerGlobalRefresh}
            />
          )}

          {effectiveTab === 'equipamentos' && (
            <EquipmentsView
              currentUser={currentUser}
              workbenches={workbenches}
              onOpenEquipment={(id) => setActiveEquipmentId(id)}
              refreshTrigger={refreshTrigger}
              onChanged={triggerGlobalRefresh}
            />
          )}

          {effectiveTab === 'estoque' && (
            <InventoryView
              currentUser={currentUser}
              refreshTrigger={refreshTrigger}
              onChanged={triggerGlobalRefresh}
              onOpenEquipment={(id) => setActiveEquipmentId(id)}
            />
          )}

          {effectiveTab === 'historico' && (
            <HistoryView
              onOpenEquipment={(id) => setActiveEquipmentId(id)}
              refreshTrigger={refreshTrigger}
            />
          )}

          {effectiveTab === 'relatorios' && (
            <ReportsView
              workbenches={workbenches}
              onOpenEquipment={(id) => setActiveEquipmentId(id)}
            />
          )}

          {effectiveTab === 'usuarios' && <UsersView currentUser={currentUser} />}

          {effectiveTab === 'configuracoes' && <SettingsView currentUser={currentUser} />}
        </main>
      </div>

      {/* Global Equipment Detail Modal */}
      {activeEquipmentId !== null && (
        <EquipmentDetailModal
          equipmentId={activeEquipmentId}
          currentUser={currentUser}
          workbenches={workbenches}
          onClose={() => setActiveEquipmentId(null)}
          onUpdated={triggerGlobalRefresh}
          onOpenInventory={() => setActiveTab('estoque')}
        />
      )}
    </div>
  );
}
