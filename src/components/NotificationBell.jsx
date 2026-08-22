import React, { useEffect, useRef, useState } from 'react';
import {
  Apple,
  Bell,
  Check,
  CheckCheck,
  CircleDollarSign,
  ExternalLink,
  Info,
  MessageSquare,
  Sparkles,
  Trash2,
  UserRound,
  X
} from 'lucide-react';
import { useNotifications } from '../hooks/useNotifications';

function formatRelativeTime(timestamp, language = 'en') {
  if (!timestamp) return language === 'ar' ? 'الآن' : 'Just now';
  const date = timestamp.seconds
    ? new Date(timestamp.seconds * 1000)
    : timestamp instanceof Date
    ? timestamp
    : new Date(timestamp);

  if (isNaN(date.getTime())) return language === 'ar' ? 'الآن' : 'Just now';

  const now = new Date();
  const diffInSeconds = Math.floor((now - date) / 1000);

  if (diffInSeconds < 60) {
    return language === 'ar' ? 'منذ لحظات' : 'Just now';
  }
  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) {
    if (language === 'ar') return `منذ ${diffInMinutes} دقيقة`;
    return `${diffInMinutes}m ago`;
  }
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) {
    if (language === 'ar') return `منذ ${diffInHours} ساعة`;
    return `${diffInHours}h ago`;
  }
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) {
    if (language === 'ar') return `منذ ${diffInDays} يوم`;
    return `${diffInDays}d ago`;
  }

  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric'
  }).format(date);
}

function getNotificationIcon(type) {
  switch (type) {
    case 'announcement':
      return <Sparkles size={16} className="notif-type-icon announcement" />;
    case 'coach_message':
      return <MessageSquare size={16} className="notif-type-icon message" />;
    case 'nutrition':
    case 'proposed_plan':
      return <Apple size={16} className="notif-type-icon nutrition" />;
    case 'payment':
    case 'receipt':
    case 'reservation':
      return <CircleDollarSign size={16} className="notif-type-icon payment" />;
    case 'new_client':
      return <UserRound size={16} className="notif-type-icon client" />;
    default:
      return <Info size={16} className="notif-type-icon default" />;
  }
}

export function NotificationBell({ isAdmin, language, onNavigate, t, user }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  const {
    deleteNotification,
    isUnread,
    loading,
    markAllAsRead,
    markAsRead,
    notifications,
    unreadCount
  } = useNotifications(user, isAdmin);

  // Close dropdown on outside click or Escape key press
  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleNotificationClick = (item) => {
    if (isUnread(item)) {
      markAsRead(item.id);
    }

    if (item.actionType === 'nav_tab' && item.actionTarget) {
      if (onNavigate) {
        onNavigate(isAdmin ? 'admin' : 'dashboard', item.actionTarget);
      }
      setIsOpen(false);
    } else if (item.actionType === 'url' && item.actionTarget) {
      window.open(item.actionTarget, '_blank', 'noopener,noreferrer');
      setIsOpen(false);
    }
  };

  if (!user) return null;

  return (
    <div className="notification-bell-container" ref={containerRef}>
      <button
        type="button"
        className={`icon-button notif-bell-btn ${isOpen ? 'active' : ''}`}
        onClick={() => setIsOpen((prev) => !prev)}
        title={t('notifications.bellTitle', 'Notifications')}
        aria-label={t('notifications.bellTitle', 'Notifications')}
        aria-expanded={isOpen}
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="notif-badge-count">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notification-dropdown-panel" role="dialog" aria-label="Notifications Panel">
          <div className="notif-panel-header">
            <div className="notif-header-title">
              <strong>{t('notifications.title', 'Notifications')}</strong>
              {unreadCount > 0 && (
                <span className="unread-pill">{unreadCount} {t('notifications.unread', 'unread')}</span>
              )}
            </div>
            <div className="notif-header-actions">
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="notif-text-btn"
                  onClick={markAllAsRead}
                  title={t('notifications.markAllRead', 'Mark all as read')}
                >
                  <CheckCheck size={14} />
                  <span>{t('notifications.markAllRead', 'Mark all read')}</span>
                </button>
              )}
              <button
                type="button"
                className="notif-close-btn"
                onClick={() => setIsOpen(false)}
                aria-label="Close notifications"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="notif-panel-body">
            {loading ? (
              <p className="notif-empty-state">{t('notifications.loading', 'Loading notifications...')}</p>
            ) : notifications.length === 0 ? (
              <div className="notif-empty-box">
                <Bell size={28} className="text-muted" />
                <p>{t('notifications.empty', 'No notifications right now.')}</p>
              </div>
            ) : (
              <div className="notif-list-items">
                {notifications.map((item) => {
                  const unread = isUnread(item);
                  return (
                    <article
                      key={item.id}
                      className={`notif-item-card ${unread ? 'unread' : 'read'}`}
                      onClick={() => handleNotificationClick(item)}
                    >
                      <div className="notif-item-icon">
                        {getNotificationIcon(item.type)}
                      </div>

                      <div className="notif-item-content">
                        <div className="notif-item-header">
                          <strong className="notif-item-title">{item.title}</strong>
                          <span className="notif-item-time">
                            {formatRelativeTime(item.createdAt, language)}
                          </span>
                        </div>
                        <p className="notif-item-body">{item.body}</p>

                        {item.actionTarget && (
                          <span className="notif-action-indicator">
                            {item.actionType === 'url' ? (
                              <>
                                <span>{t('notifications.openLink', 'Open link')}</span>
                                <ExternalLink size={12} />
                              </>
                            ) : (
                              <span>{t('notifications.viewDetails', 'Tap to view')}</span>
                            )}
                          </span>
                        )}
                      </div>

                      <div className="notif-item-controls" onClick={(e) => e.stopPropagation()}>
                        {unread && (
                          <button
                            type="button"
                            className="notif-item-action-btn"
                            onClick={() => markAsRead(item.id)}
                            title={t('notifications.markRead', 'Mark as read')}
                          >
                            <Check size={14} />
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            className="notif-item-action-btn danger"
                            onClick={() => deleteNotification(item.id)}
                            title={t('notifications.delete', 'Delete notification')}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
