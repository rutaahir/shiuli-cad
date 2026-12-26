import React, { useState, useEffect } from 'react';
import { PageId, AdminModuleId, StaffMember, AdminNotification, ActivityLogItem } from '../types';
import { appStore } from '../services/store';
import { api } from '../services/api';

import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminOverviewModule } from '../components/admin/AdminOverviewModule';
import { AdminCatalogModule } from '../components/admin/AdminCatalogModule';
import { AdminApprovalsModule } from '../components/admin/AdminApprovalsModule';
import { AdminCustomRequestsModule } from '../components/admin/AdminCustomRequestsModule';
import { AdminCustomOptionsModule } from '../components/admin/AdminCustomOptionsModule';
import { AdminStaffModule } from '../components/admin/AdminStaffModule';
import { AdminOrdersModule } from '../components/admin/AdminOrdersModule';
import { AdminDeadlinesModule } from '../components/admin/AdminDeadlinesModule';
import { AdminPaymentsModule } from '../components/admin/AdminPaymentsModule';
import { AdminCreditsModule } from '../components/admin/AdminCreditsModule';
import { AdminClientsModule } from '../components/admin/AdminClientsModule';
import { AdminSettingsModule } from '../components/admin/AdminSettingsModule';
import { AdminStaffManagersModule } from '../components/admin/AdminStaffManagersModule';
import { StaffManagerAssignedWorkModule } from '../components/admin/StaffManagerAssignedWorkModule';

import { AdminServicesModule } from '../components/admin/AdminServicesModule';
import { AdminFileEditsModule } from '../components/admin/AdminFileEditsModule';
import { AdminPortfolioModule } from '../components/admin/AdminPortfolioModule';
import { AdminContactModule } from '../components/admin/AdminContactModule';
import { AuthModal } from '../components/AuthModal';
import { useAuth } from '../context/AuthContext';

interface SuperAdminPageProps {
  onNavigate: (page: PageId, extraId?: string) => void;
  initialTab?: AdminModuleId;
}

const STAFF_MANAGER_ALLOWED_MODULES: AdminModuleId[] = [
  'my-work',
  'file-edits',
  'approvals',
  'custom-requests',
  'contact-inquiries',
  'orders',
  'deadlines',
];

export const SuperAdminPage: React.FC<SuperAdminPageProps> = ({ onNavigate, initialTab }) => {
  const { user, logout } = useAuth();
  const isStaffManager = Boolean(user?.role === 'staff_manager' && !user?.is_superuser);

  const sanitizeModule = (mod?: AdminModuleId): AdminModuleId => {
    if (isStaffManager) {
      if (mod && STAFF_MANAGER_ALLOWED_MODULES.includes(mod)) {
        return mod;
      }
      return 'custom-requests';
    }
    if (!mod || (mod as string) === 'analytics' || (mod as string) === 'notifications') {
      return 'overview';
    }
    return mod;
  };

  const [activeModule, setActiveModuleState] = useState<AdminModuleId>(sanitizeModule(initialTab));
  const [highlightedOrderId, setHighlightedOrderId] = useState<number | null>(null);

  // Sync state from URL tab param or role change
  useEffect(() => {
    setActiveModuleState((prev) => sanitizeModule(initialTab || prev));
  }, [initialTab, isStaffManager]);

  const setActiveModule = (mod: AdminModuleId) => {
    setActiveModuleState(mod);
    onNavigate('admin', mod);
  };

  // Shared Admin State from appStore (Persisted!)
  const [staffList, setStaffList] = useState<StaffMember[]>(() => appStore.getStaffList());
  const [notifications, setNotifications] = useState<AdminNotification[]>(() => appStore.getNotifications());
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>(() => appStore.getActivityLogs());

  // Real-time synchronization when staff updates profile photo or details
  useEffect(() => {
    const handleStaffSync = (e: any) => {
      const updatedList = e?.detail || appStore.getStaffList();
      if (Array.isArray(updatedList) && updatedList.length > 0) {
        setStaffList(updatedList);
      }
    };
    window.addEventListener('shiuli_staff_updated', handleStaffSync);
    window.addEventListener('storage', handleStaffSync);
    return () => {
      window.removeEventListener('shiuli_staff_updated', handleStaffSync);
      window.removeEventListener('storage', handleStaffSync);
    };
  }, []);

  // Fetch live staff on mount to keep all admin modules synchronized
  useEffect(() => {
    api.getStaffList()
      .then((data: any) => {
        const rawList = Array.isArray(data) ? data : (data?.results || []);
        const stored = appStore.getStaffList();
        if (rawList.length > 0) {
          const mapped: StaffMember[] = rawList.map((item: any) => {
            const localMatch = stored.find(
              (s) => s.id === item.id?.toString() || (s.email && s.email.toLowerCase() === item.email?.toLowerCase())
            );
            return {
              id: item.id.toString(),
              name: `${item.first_name || ''} ${item.last_name || ''}`.trim() || item.username,
              email: item.email,
              phone: item.phone_number || '',
              avatar: item.profile_photo || '',
              role: item.specialty_tags || 'CAD Modeller',
              status: item.is_active_staff ? 'active' : 'inactive',
              maxJobLimit: item.max_concurrent_jobs || 2,
              currentLoad: item.current_load || 0,
              jobsCompleted: item.total_jobs_completed || 0,
              rating: item.rating_average ? parseFloat(item.rating_average) : 5.0,
              totalEarnings: 0,
              activeJobs: item.active_jobs || [],
            };
          });
          setStaffList(mapped);
          appStore.saveStaffList(mapped);
        }
      })
      .catch(() => {});
  }, []);

  // Assignment Rules & Escalation Timer State from appStore
  const initialSettings = appStore.getSettings();
  const [escalationTimerMinutes, setEscalationTimerMinutesState] = useState<number>(
    initialSettings.escalationTimerMinutes
  );
  const [assignmentMode, setAssignmentModeState] = useState<'first-accept' | 'least-loaded'>(
    initialSettings.assignmentMode
  );

  const setEscalationTimerMinutes = (min: number) => {
    setEscalationTimerMinutesState(min);
    appStore.saveSettings({ escalationTimerMinutes: min, assignmentMode });
  };

  const setAssignmentMode = (mode: 'first-accept' | 'least-loaded') => {
    setAssignmentModeState(mode);
    appStore.saveSettings({ escalationTimerMinutes, assignmentMode: mode });
  };

  const handleUpdateStaffLimit = (staffId: string, newLimit: number) => {
    const updated = appStore.updateStaffLimit(staffId, newLimit);
    setStaffList(updated);
  };

  const handleToggleStaffStatus = (staffId: string) => {
    const updated = appStore.toggleStaffStatus(staffId);
    setStaffList(updated);
  };

  const handleAddStaff = (newStaff: StaffMember) => {
    const updated = appStore.addStaff(newStaff);
    setStaffList(updated);
  };

  const handleDeleteStaff = (staffId: string) => {
    const updated = appStore.deleteStaff(staffId);
    setStaffList(updated);
  };

  const handleMarkNotificationRead = (id: string) => {
    const updated = notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
    setNotifications(updated);
    appStore.saveNotifications(updated);
  };

  const handleMarkAllNotificationsRead = () => {
    const updated = notifications.map((n) => ({ ...n, read: true }));
    setNotifications(updated);
    appStore.saveNotifications(updated);
  };

  const handleAddNotification = (notif: Omit<AdminNotification, 'id' | 'timestamp' | 'read'>) => {
    const newNotif: AdminNotification = {
      ...notif,
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      read: false,
    };
    setNotifications((prev) => {
      const updated = [newNotif, ...prev].slice(0, 40);
      appStore.saveNotifications(updated);
      return updated;
    });
  };

  const handlePostAnnouncement = (title: string, message: string) => {
    const newNotif: AdminNotification = {
      id: `notif-${Date.now()}`,
      type: 'system',
      title: `[ANNOUNCEMENT] ${title}`,
      message,
      timestamp: 'Just now',
      read: false,
    };
    const updated = [newNotif, ...notifications];
    setNotifications(updated);
    appStore.saveNotifications(updated);
  };

  return (
    <>
    <AdminLayout
      activeModule={activeModule}
      onSelectModule={setActiveModule}
      notifications={notifications}
      onMarkNotificationRead={handleMarkNotificationRead}
      onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
      onAddNotification={handleAddNotification}
      onExitAdmin={() => logout()}
    >
      {!isStaffManager && activeModule === 'overview' && (
        <AdminOverviewModule
          staffList={staffList}
          onSelectModule={setActiveModule}
          onUpdateStaffLimit={handleUpdateStaffLimit}
          escalationTimerMinutes={escalationTimerMinutes}
          activityLogs={activityLogs}
        />
      )}

      {!isStaffManager && activeModule === 'catalog' && <AdminCatalogModule />}

      {!isStaffManager && activeModule === 'services' && <AdminServicesModule />}

      {activeModule === 'file-edits' && <AdminFileEditsModule />}

      {!isStaffManager && activeModule === 'portfolio' && <AdminPortfolioModule />}

      {activeModule === 'approvals' && <AdminApprovalsModule />}

      {activeModule === 'custom-requests' && (
        <AdminCustomRequestsModule
          staffList={staffList}
          onOpenMasterOrder={(orderId) => {
            setHighlightedOrderId(orderId);
            setActiveModule('orders');
          }}
        />
      )}

      {!isStaffManager && activeModule === 'custom-options' && <AdminCustomOptionsModule />}

      {activeModule === 'contact-inquiries' && <AdminContactModule />}

      {activeModule === 'orders' && (
        <AdminOrdersModule
          staffList={staffList}
          highlightedOrderId={highlightedOrderId}
          onClearHighlight={() => setHighlightedOrderId(null)}
        />
      )}

      {isStaffManager && activeModule === 'my-work' && <StaffManagerAssignedWorkModule />}

      {activeModule === 'deadlines' && (
        <AdminDeadlinesModule
          staffList={staffList}
          onOpenMasterOrder={(orderId) => {
            setHighlightedOrderId(orderId);
            setActiveModule('orders');
          }}
        />
      )}

      {!isStaffManager && activeModule === 'staff' && (
        <AdminStaffModule
          staffList={staffList}
          onUpdateStaffLimit={handleUpdateStaffLimit}
          onToggleStaffStatus={handleToggleStaffStatus}
          onAddStaff={handleAddStaff}
          onDeleteStaff={handleDeleteStaff}
          escalationTimerMinutes={escalationTimerMinutes}
          onChangeEscalationTimer={setEscalationTimerMinutes}
          assignmentMode={assignmentMode}
          onChangeAssignmentMode={setAssignmentMode}
        />
      )}

      {!isStaffManager && activeModule === 'payments' && <AdminPaymentsModule />}

      {!isStaffManager && activeModule === 'credits' && <AdminCreditsModule />}

      {!isStaffManager && activeModule === 'clients' && <AdminClientsModule />}

      {!isStaffManager && activeModule === 'settings' && <AdminSettingsModule />}

      {!isStaffManager && activeModule === 'staff-managers' && <AdminStaffManagersModule />}
    </AdminLayout>
    <AuthModal />
    </>
  );
};
