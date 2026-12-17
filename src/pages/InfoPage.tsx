import React, { useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/api.ts';

export type InfoSlug = 'about' | 'contact' | 'faq' | 'privacy' | 'terms' | 'copyright' | 'cookies';

export function InfoPage({ page }: { page: InfoSlug }) {
  const { lang } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/contact', {
        method: 'POST',
        body: JSON.stringify({ name, email, subject, message }),
      });
      setSent(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message');
    }
  };

  const contentMap: Record<
    InfoSlug,
    { titleEn: string; titleAr: string; sectionsEn: string[]; sectionsAr: string[] }
  > = {
    about: {
      titleEn: 'About CSPORTS',
      titleAr: 'عن منصة CSPORTS',
      sectionsEn: [
        'CSPORTS is a modern multilingual sports streaming platform engineered for Arabic-speaking audiences worldwide with full Arabic (RTL) and English (LTR) support.',
        'We deliver authorized live sports channels, complete match replays, and championship highlights using adaptive bitrate streaming (HLS and MPEG-DASH) up to 4K UHD.',
      ],
      sectionsAr: [
        'منصة CSPORTS هي منصة بث رياضي حديثة متعددة اللغات مصممة للجمهور العربي حول العالم مع دعم كامل للغتين العربية والإنجليزية.',
        'نوفر قنوات رياضية مباشرة مرخصة وإعادات كاملة للمباريات وملخصات البطولات بتقنية البث المتكيف HLS و MPEG-DASH حتى دقة 4K.',
      ],
    },
    contact: {
      titleEn: 'Contact Us',
      titleAr: 'تواصل معنا',
      sectionsEn: [
        'Reach our broadcast operations and support team directly at support@csports.tv or use the contact form below.',
      ],
      sectionsAr: [
        'تواصل مع فريق التشغيل والدعم مباشرة عبر البريد support@csports.tv أو من خلال نموذج المراسلة أدناه.',
      ],
    },
    faq: {
      titleEn: 'Frequently Asked Questions',
      titleAr: 'الأسئلة الشائعة',
      sectionsEn: [
        'Why do I need an account to watch live channels? Registration ensures authorized stream delivery, protects broadcasting rights, and enables favorites and 30-day viewing history.',
        'Which streaming formats are supported? CSPORTS supports HLS and MPEG-DASH with adaptive bitrate switching and manual resolution selection.',
        'How does email verification work? After registering, verify your 6-digit code inside Account > Security to unlock live streaming.',
      ],
      sectionsAr: [
        'لماذا يجب إنشاء حساب لمشاهدة البث؟ يضمن التسجيل حماية حقوق البث المرخص وتفعيل قائمة المفضلة وسجل المشاهدة لآخر 30 يوماً.',
        'ما هي صيغ البث المدعومة؟ تدعم المنصة بث HLS و MPEG-DASH مع التكيف التلقائي للسرعة واختيار الجودة يدوياً.',
        'كيف يتم توثيق البريد الإلكتروني؟ بعد التسجيل أدخل رمز التوثيق المكون من 6 أرقام من لوحة الحساب لتفعيل البث المباشر.',
      ],
    },
    privacy: {
      titleEn: 'Privacy Policy',
      titleAr: 'سياسة الخصوصية',
      sectionsEn: [
        'User profiles on CSPORTS are private by default. We collect only essential account, device session, and 30-day viewing history data required to operate streaming playback.',
        'Users may revoke active device sessions or request full account deletion at any time from their Account Security dashboard.',
      ],
      sectionsAr: [
        'تكون ملفات المستخدمين خاصة افتراضياً على منصة CSPORTS. نحتفظ فقط بالبيانات اللازمة لتشغيل البث وإدارة الجلسات وسجل آخر 30 يوماً.',
        'يمكنك إنهاء جلسات الأجهزة أو طلب حذف الحساب في أي وقت من إعدادات الأمان في لوحة حسابك.',
      ],
    },
    terms: {
      titleEn: 'Terms of Service',
      titleAr: 'شروط الخدمة',
      sectionsEn: [
        'By accessing CSPORTS, you agree to watch broadcasts strictly for personal, non-commercial viewing and respect community comment guidelines.',
        'Re-broadcasting, unauthorized stream extraction, or abusive behavior may result in account suspension.',
      ],
      sectionsAr: [
        'باستخدامك منصة CSPORTS فإنك توافق على مشاهدة القنوات للاستخدام الشخصي غير التجاري والالتزام بضوابط التعليقات.',
        'يُحظر إعادة توزيع البث أو محاولة سحب الروابط بشكل غير مصرح به.',
      ],
    },
    copyright: {
      titleEn: 'Copyright & Broadcasting Rights',
      titleAr: 'حقوق النشر وحقوق البث',
      sectionsEn: [
        'CSPORTS distributes only legally authorized live sports channels and licensed third-party media feeds.',
        'Rights holders wishing to inquire about licensing or compliance can contact rights@csports.tv.',
      ],
      sectionsAr: [
        'تبث منصة CSPORTS القنوات الرياضية المرخصة والمصادر المعتمدة قانونياً فقط.',
        'للاستفسارات المتعلقة بحقوق البث أو التراخيص يرجى التواصل عبر rights@csports.tv.',
      ],
    },
    cookies: {
      titleEn: 'Cookie Policy',
      titleAr: 'سياسة ملفات الارتباط',
      sectionsEn: [
        'CSPORTS uses essential browser storage solely for your preferred interface language (Arabic/English) and color theme (Dark/Light).',
      ],
      sectionsAr: [
        'تستخدم منصة CSPORTS التخزين المحلي الضروري فقط لحفظ تفضيل لغة الواجهة والمظهر الداكن أو الفاتح.',
      ],
    },
  };

  const info = contentMap[page];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
      <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
        {lang === 'ar' ? info.titleAr : info.titleEn}
      </h1>

      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-4">
        {(lang === 'ar' ? info.sectionsAr : info.sectionsEn).map((paragraph, i) => (
          <p key={i} className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            {paragraph}
          </p>
        ))}

        {page === 'contact' && (
          <form onSubmit={handleContact} className="pt-4 space-y-3 border-t border-slate-200 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                className="min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={lang === 'ar' ? 'البريد الإلكتروني' : 'Email Address'}
                className="min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={lang === 'ar' ? 'الموضوع' : 'Subject'}
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            />
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={lang === 'ar' ? 'رسالتك...' : 'Your message...'}
              className="w-full p-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            />
            <button
              type="submit"
              className="min-h-[44px] px-6 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
            >
              {lang === 'ar' ? 'إرسال الرسالة' : 'Send Message'}
            </button>
            {sent && (
              <p className="text-xs text-emerald-500 font-medium">
                {lang === 'ar' ? 'تم استلام رسالتك بنجاح.' : 'Your message has been received.'}
              </p>
            )}
            {error && <p className="text-xs text-red-500">{error}</p>}
          </form>
        )}
      </div>
    </div>
  );
}
