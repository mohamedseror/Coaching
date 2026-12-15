import React, { useState } from 'react';
import { ArrowLeft, Mail, Phone, Send, MessageSquare, Clock3, ShieldCheck } from 'lucide-react';
import { addDoc, collection, db, serverTimestamp } from '../firebase';
import { contactInfo } from '../data/content.js';
import { createNotification } from '../hooks/useNotifications.js';

const initialForm = { name: '', email: '', phone: '', message: '' };

export default function SupportPage({ onBack, t, language = 'ar' }) {
  const isAr = language === 'ar';
  const [form, setForm] = useState(initialForm);
  const [status, setStatus] = useState({ type: '', text: '' });
  const [submitting, setSubmitting] = useState(false);

  const supportEmail = contactInfo.supportEmail || 'support@elevatewithmalek.com';
  const supportPhone = contactInfo.supportPhone || contactInfo.whatsappNumber;

  async function handleSubmit(event) {
    event.preventDefault();
    setStatus({ type: '', text: '' });
    const name = form.name.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();
    const message = form.message.trim();
    if (!name || !email || !phone || !message) {
      setStatus({ type: 'error', text: t('support.errors.required', 'Please fill in all fields.') });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus({ type: 'error', text: t('support.errors.email', 'Please enter a valid email address.') });
      return;
    }
    if (!db) {
      setStatus({ type: 'error', text: t('support.errors.unavailable', 'Support is not available right now. Please email us directly.') });
      return;
    }
    setSubmitting(true);
    try {
      const ref = await addDoc(collection(db, 'supportTickets'), {
        name,
        email,
        phone,
        message,
        status: 'new',
        source: 'support_page',
        locale: language,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      try {
        await createNotification({
          id: `support_ticket_${ref.id}`,
          type: 'support',
          title: 'New support message',
          body: `${name} sent a support message.`,
          recipientType: 'admin',
          actionType: 'nav_tab',
          actionTarget: 'requests',
          priority: 'high',
          createdBy: 'support_form',
        });
      } catch (notificationError) {
        console.warn('Support ticket saved but admin notification failed:', notificationError);
      }
      setForm(initialForm);
      setStatus({ type: 'success', text: t('support.success', 'Your message was sent. We will get back to you soon.') });
    } catch (error) {
      console.error('Failed to submit support ticket:', error);
      setStatus({ type: 'error', text: t('support.errors.submit', 'Could not send your message. Please try again or email us directly.') });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="legal-page support-page" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="legal-container support-container">
        <a className="legal-back" href="/" onClick={(event) => { event.preventDefault(); onBack?.(); }}>
          <ArrowLeft size={18} />
          <span>{isAr ? 'العودة للرئيسية' : 'Back to Home'}</span>
        </a>

        <header className="legal-header support-header">
          <div className="legal-header-icon">
            <MessageSquare size={28} />
          </div>
          <p className="eyebrow">{t('support.eyebrow', 'Support')}</p>
          <h1 className="legal-title">{t('support.title', 'How can we help?')}</h1>
          <p className="legal-updated">{t('support.subtitle', 'Send us your issue or question and we will contact you as soon as possible.')}</p>
        </header>

        <div className="support-layout">
          <section className="support-card">
            <div className="support-card-head">
              <h2>{t('support.formTitle', 'Send a message')}</h2>
              <p>{t('support.formBody', 'Leave your details and complaint/message. It will reach the support team and we will follow up with you.')}</p>
            </div>
            <form className="support-form" onSubmit={handleSubmit}>
              <label className="support-field">
                <span>{t('support.name', 'Full name')}</span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={t('support.namePlaceholder', 'Your name')}
                  autoComplete="name"
                  maxLength={120}
                  required
                />
              </label>
              <label className="support-field">
                <span>{t('support.email', 'Email address')}</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder={t('support.emailPlaceholder', 'name@example.com')}
                  autoComplete="email"
                  maxLength={160}
                  required
                />
              </label>
              <label className="support-field">
                <span>{t('support.phone', 'Phone number')}</span>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder={t('support.phonePlaceholder', '01xxxxxxxxx')}
                  autoComplete="tel"
                  maxLength={40}
                  required
                />
              </label>
              <label className="support-field">
                <span>{t('support.message', 'Your message / complaint')}</span>
                <textarea
                  rows={6}
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  placeholder={t('support.messagePlaceholder', 'Tell us what happened and how we can help...')}
                  maxLength={2000}
                  required
                />
              </label>

              {status.text ? <p className={`form-status ${status.type === 'error' ? 'form-error' : 'form-success'}`}>{status.text}</p> : null}

              <div style={{display:'flex',gap:'12px',flexWrap:'wrap',alignItems:'center',marginTop:4}}>
                <button className="primary-action support-submit" type="submit" disabled={submitting}>
                  <Send size={18} />
                  {submitting ? t('support.sending', 'Sending...') : t('support.submit', 'Send message')}
                </button>
                <a className="ghost-action" href={`mailto:${supportEmail}?subject=${encodeURIComponent('Support request - Elevate with Malek')}&body=${encodeURIComponent(`Name: ${form.name}\nEmail: ${form.email}\nPhone: ${form.phone}\n\n${form.message}`)}`}>
                  {t('support.sendEmailInstead', 'Send by email instead')}
                </a>
              </div>
            </form>
          </section>

          <aside className="support-side">
            <div className="support-info-card">
              <p className="support-side-label">{t('support.directTitle', 'Direct contact')}</p>
              <a className="support-contact-row" href={`mailto:${supportEmail}`}>
                <span className="support-contact-icon"><Mail size={18} /></span>
                <span>
                  <strong>{t('support.emailLabel', 'Email')}</strong>
                  <small>{supportEmail}</small>
                </span>
              </a>
              <a className="support-contact-row" href={`tel:${supportPhone}`}>
                <span className="support-contact-icon"><Phone size={18} /></span>
                <span>
                  <strong>{t('support.phoneLabel', 'Phone / WhatsApp')}</strong>
                  <small>{supportPhone}</small>
                </span>
              </a>
              <a className="support-contact-row" href={contactInfo.whatsappLink} target="_blank" rel="noopener noreferrer">
                <span className="support-contact-icon"><MessageSquare size={18} /></span>
                <span>
                  <strong>{t('support.whatsappLabel', 'WhatsApp')}</strong>
                  <small>{t('support.whatsappHint', 'Fastest for quick follow-up')}</small>
                </span>
              </a>
            </div>

            <div className="support-info-card muted">
              <div className="support-meta-line"><Clock3 size={16} /><span>{t('support.responseTime', 'We usually reply as soon as possible.')}</span></div>
              <div className="support-meta-line"><ShieldCheck size={16} /><span>{t('support.privacyNote', 'Your details are used only to respond to your request.')}</span></div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
