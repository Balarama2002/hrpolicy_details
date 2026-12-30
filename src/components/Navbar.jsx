import React, { useState, useRef, useEffect } from 'react';
import { 
  Bot, 
  Sun, 
  Moon, 
  LogOut, 
  User, 
  Users, 
  Crown, 
  Code2,
  BarChart3,
  Building2,
  ShieldCheck,
  HardDrive,
  MessageSquare,
  Cpu,
  Briefcase,
  Ticket,
  ChevronDown,
  Plug,
  BookOpen,
  Settings,
  Monitor
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import UserQuotaIndicator from './UserQuotaIndicator';

export default function Navbar({ 
  onRefresh, 
  isRefreshing, 
  onOpenAdminPortal,
  activePage = 'analytics',
  onSelectPage,
  theme, 
  themeMode = 'light',
  onToggleTheme,
  logs = [] 
}) {
  const isDark = theme === 'dark';
  const { user, signOut, isAdmin, isHR, isSuperAdmin } = useAuth();
  const [isConnectorsOpen, setIsConnectorsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const connectorsMenuRef = useRef(null);
  const profileMenuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (connectorsMenuRef.current && !connectorsMenuRef.current.contains(e.target)) {
        setIsConnectorsOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setIsProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const connectorItems = [
    { id: 'sources', label: 'Data Sources', desc: 'Google Drive, SharePoint, S3', icon: HardDrive },
    { id: 'channels', label: 'Channels', desc: 'Teams, Slack, Google Chat', icon: MessageSquare },
    { id: 'ai_vector', label: 'AI & Vector DB', desc: 'Pinecone, Supabase, LLMs', icon: Cpu },
    { id: 'business_apps', label: 'ITSM & HRMS', desc: 'Jira, ServiceNow, greytHR', icon: Briefcase },
  ];
  const activeConnector = connectorItems.find((item) => item.id === activePage);

  const displayName = user?.user_metadata?.full_name || user?.full_name || user?.email?.split('@')[0] || 'User';
  const initial = (displayName[0] || 'U').toUpperCase();
  const hour = new Date().getHours();
  const timeGreeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <header className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 sticky top-0 z-40 transition-colors duration-200 shadow-sm dark:shadow-none">
      <div className="w-full max-w-[1850px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="flex items-center justify-between h-16">
          
          {/* Left: Branding & Role Badge */}
          <div className="flex items-center gap-3">
            {user?.logo_url ? (
              <img
                key="nav-logo-img"
                src={user.logo_url}
                alt={user?.company_name || 'Company Logo'}
                className="w-10 h-10 rounded-xl object-contain bg-white border border-slate-200 dark:border-slate-700 p-1 shadow-sm shrink-0"
              />
            ) : (
              <div key="nav-logo-fallback" className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-blue-500/20 ring-1 ring-white/10 shrink-0">
                <Bot className="w-5 h-5 text-white" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2 whitespace-nowrap">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight whitespace-nowrap">
                  {user?.bot_display_name ||
                    (user?.company_name
                      ? `${user.company_name} HR Companion`
                      : 'HR Companion')}
                </h1>
                {isSuperAdmin ? (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 whitespace-nowrap shrink-0">
                    <ShieldCheck className="w-3 h-3" />
                    Super Admin
                  </span>
                ) : isAdmin ? (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30 whitespace-nowrap shrink-0">
                    <Crown className="w-3 h-3" />
                    Admin
                  </span>
                ) : isHR ? (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 whitespace-nowrap shrink-0">
                    <ShieldCheck className="w-3 h-3" />
                    HR
                  </span>
                ) : (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 whitespace-nowrap shrink-0">
                    <Code2 className="w-3 h-3" />
                    Technical
                  </span>
                )}
              </div>
            </div>

            {/* Top-Level Segmented Enterprise Navigation Tabs (Admin, Super Admin, & HR) */}
            {(isAdmin || isHR) && typeof onSelectPage === 'function' && (
              <nav className="hidden md:flex items-center gap-1 ml-3 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/60 shrink-0">
                {[
                  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
                  { id: 'jira_tickets', label: 'JIRA Tickets', icon: Ticket },
                  { id: 'policy_gaps', label: 'Policy Gaps', icon: BookOpen },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activePage === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setIsConnectorsOpen(false);
                        onSelectPage(tab.id);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-200/80 dark:ring-slate-700'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-indigo-600 dark:text-indigo-400' : ''}`} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}

                {isAdmin && (
                  <div className="relative" ref={connectorsMenuRef}>
                    <button
                      type="button"
                      onClick={() => setIsConnectorsOpen((prev) => !prev)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                        activeConnector
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-200/80 dark:ring-slate-700'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Plug className={`w-3.5 h-3.5 shrink-0 ${activeConnector ? 'text-indigo-600 dark:text-indigo-400' : ''}`} />
                      <span>{activeConnector ? activeConnector.label : 'Connectors'}</span>
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isConnectorsOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {isConnectorsOpen && (
                      <div className="absolute left-0 mt-2 w-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 z-50 animate-fadeIn">
                        {connectorItems.map((item) => {
                          const ItemIcon = item.icon;
                          const active = activePage === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setIsConnectorsOpen(false);
                                onSelectPage(item.id);
                              }}
                              className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                                active
                                  ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                                  : 'hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <ItemIcon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
                              <div>
                                <div className="text-xs font-bold leading-tight">{item.label}</div>
                                <div className="text-[10px] text-slate-400 mt-0.5">{item.desc}</div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsConnectorsOpen(false);
                      onSelectPage('customers');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                      activePage === 'customers'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-200/80 dark:ring-slate-700'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Building2 className={`w-3.5 h-3.5 shrink-0 ${activePage === 'customers' ? 'text-indigo-600 dark:text-indigo-400' : ''}`} />
                    <span>Customers</span>
                  </button>
                )}
              </nav>
            )}
          </div>

          {/* Right: Admin Portal & Profile Dropdown */}
          <div className="flex items-center gap-2 sm:gap-3">

            {/* Admin Portal Button (Strictly Visible to Admin Only) */}
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdminPortal}
                className="px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 active:scale-95 transition-all shadow-md shadow-purple-500/20 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                title="Manage users, access permissions, and assign roles"
              >
                <Users className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Admin Portal</span>
              </button>
            )}

            {/* User Daily Quota Indicator (Visible to Employees & Technical Staff) */}
            {!isAdmin && !isHR && user && (
              <UserQuotaIndicator 
                user={user} 
                logs={logs} 
                variant="compact" 
              />
            )}

            {/* User Profile Dropdown (Greeting, Settings, Theme: Light/Dark/System, Sign Out) */}
            {user && (
              <div className="relative pl-2 border-l border-slate-200 dark:border-slate-800" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsProfileOpen((prev) => !prev)}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 text-xs transition-all cursor-pointer"
                  title={`${timeGreeting}, ${displayName}`}
                >
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 ${
                    isAdmin 
                      ? 'bg-gradient-to-tr from-purple-600 to-indigo-600' 
                      : isHR
                      ? 'bg-gradient-to-tr from-emerald-600 to-teal-600'
                      : 'bg-gradient-to-tr from-blue-600 to-cyan-500'
                  }`}>
                    {initial}
                  </div>
                  <span className="hidden md:inline font-medium text-slate-700 dark:text-slate-200 max-w-[140px] truncate">
                    {displayName}
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isProfileOpen ? 'rotate-180' : ''}`} />
                </button>

                {isProfileOpen && (
                  <div className="absolute right-0 mt-2 w-68 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-2 z-50 animate-fadeIn">
                    {/* Time-based Greeting & Account Info */}
                    <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 mb-1.5">
                      <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                        {timeGreeting}, {displayName.split(' ')[0]}
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate mt-0.5">
                        {displayName}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        {user.email}
                      </div>
                    </div>

                    {/* Settings (Admin & Super Admin) */}
                    {isAdmin && typeof onSelectPage === 'function' && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileOpen(false);
                          onSelectPage('settings');
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer mb-1 ${
                          activePage === 'settings'
                            ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Settings className="w-4 h-4 text-slate-400" />
                        <span>Settings</span>
                      </button>
                    )}

                    {/* Theme Selector: Light / Dark / System */}
                    <div className="px-3 py-2 border-t border-b border-slate-100 dark:border-slate-800 my-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                        Theme
                      </div>
                      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                        {[
                          { id: 'light', label: 'Light', icon: Sun },
                          { id: 'dark', label: 'Dark', icon: Moon },
                          { id: 'system', label: 'System', icon: Monitor },
                        ].map((opt) => {
                          const Icon = opt.icon;
                          const active = themeMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onToggleTheme?.(opt.id)}
                              className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                                active
                                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                              }`}
                            >
                              <Icon className="w-3 h-3" />
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Sign Out */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileOpen(false);
                        signOut();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer mt-1"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      </div>
    </header>
  );
}
