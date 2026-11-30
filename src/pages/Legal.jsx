import React from 'react';
import { ArrowLeft, FileText, Shield, RotateCcw } from 'lucide-react';

const SECTIONS = {
  privacy: {
    icon: Shield,
    en: {
      title: 'Privacy Policy',
      updated: 'Last updated: October 27, 2026',
      content: [
        {
          heading: '1. Introduction',
          body: [
            'Elevate with Malek ("we", "our", "us") operates this coaching platform. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you use our website and services.'
          ]
        },
        {
          heading: '2. Information We Collect',
          body: [
            'We collect the following personal information:',
            '- Account information: full name, email address, phone number, password (hashed by Firebase Auth)',
            '- Health & fitness information: age, weight, height, activity level, goals, posture/medical info you provide',
            '- Media: body photos (front/side) uploaded for assessment purposes',
            '- Payment information: payment method, receipt images uploaded for manual verification (InstaPay/Vodafone)',
            '- Usage data: daily logs, nutrition plans, progress, AI coach chat history, notifications'
          ]
        },
        {
          heading: '3. How We Use Your Information',
          body: [
            '- To provide and manage your coaching account and subscription',
            '- To create personalized nutrition plans and training recommendations',
            '- To verify payments and manage your access',
            '- To provide AI coaching assistance',
            '- To communicate with you about your progress and account',
            '- To maintain security and prevent fraud'
          ]
        },
        {
          heading: '4. Third-Party Services',
          body: [
            'We use the following third-party services to operate our platform:',
            '- Firebase (Google) - Authentication, Firestore Database, Cloud Functions, App Check',
            '- Cloudinary - Media storage and delivery',
            '- Google Gemini - AI coaching responses',
            '- WhatsApp - Customer support communication'
          ]
        },
        {
          heading: '5. Data Sharing',
          body: [
            'We do not sell your personal information. We only share data with third-party processors necessary to provide our services, and only as described above. Your body photos and health information are treated as sensitive data and are only accessible to authorized personnel (admin) for coaching purposes.'
          ]
        },
        {
          heading: '6. Data Security',
          body: [
            'We implement appropriate technical and organizational measures to protect your data. However, no method of transmission over the internet is 100% secure. We use Firebase security rules, encrypted connections, and access controls to protect your information.'
          ]
        },
        {
          heading: '7. Data Retention & Deletion',
          body: [
            'We retain your personal data for as long as necessary to provide our services and comply with legal obligations. You may request deletion of your account and personal data by contacting us via WhatsApp. We will delete or anonymize your data within a reasonable timeframe, except where we are required to retain certain records for legal or financial purposes.'
          ]
        },
        {
          heading: '8. Your Rights',
          body: [
            'Under Egyptian Personal Data Protection Law No. 151 of 2020, you have the right to:',
            '- Access your personal data',
            '- Request correction of inaccurate data',
            '- Request deletion of your data (subject to legal exceptions)',
            '- Object to certain processing activities',
            '- Withdraw consent where applicable'
          ]
        },
        {
          heading: '9. Contact Us',
          body: [
            'For privacy-related questions or requests, please contact us via WhatsApp: +201132663036'
          ]
        }
      ]
    },
    ar: {
      title: 'سياسة الخصوصية',
      updated: 'آخر تحديث: 27 أكتوبر 2026',
      content: [
        {
          heading: '١. مقدمة',
          body: [
            'يُدير موقع Elevate with Malek منصة الكوتشينج هذه. توضح سياسة الخصوصية هذه كيفية جمعنا لمعلوماتك واستخدامها وحمايتها عند استخدامك للخدمة.'
          ]
        },
        {
          heading: '٢. المعلومات التي نجمعها',
          body: [
            'نجمع المعلومات التالية:',
            '- معلومات الحساب: الاسم الكامل، البريد الإلكتروني، رقم الهاتف، كلمة المرور (مشفرة)',
            '- معلومات الصحة واللياقة: العمر، الوزن، الطول، مستوى النشاط، الأهداف، وضعية الجسم أو معلومات طبية تقدمها',
            '- الصور: صور الجسم (أمامية وجانبية) لأغراض التقييم',
            '- معلومات الدفع: طريقة الدفع، صور الإيصالات للتحقق اليدوي (إنستاباي/فودافون كاش)',
            '- بيانات الاستخدام: سجلات يومية، خطط غذائية، التقدم، محادثات مدرب الذكاء الاصطناعي، الإشعارات',
            '- بيانات تقنية: عنوان IP، نوع المتصفح، معلومات الجهاز'
          ]
        },
        {
          heading: '٣. كيف نستخدم معلوماتك',
          body: [
            '- لتقديم وإدارة حسابك والاشتراك',
            '- لإنشاء خطط غذائية وتدريبية مخصصة',
            '- للتحقق من المدفوعات وإدارة صلاحيات الوصول',
            '- لتقديم خدمة المدرب الذكي',
            '- للتواصل معك بشأن التقدم والحساب',
            '- للحفاظ على الأمان ومنع الاحتيال'
          ]
        },
        {
          heading: '٤. خدمات الطرف الثالث',
          body: [
            '- Firebase (Google): المصادقة، قاعدة البيانات، الوظائف، حماية التطبيق',
            '- Cloudinary: تخزين وتسليم الوسائط',
            '- Google Gemini: ردود المدرب الذكي',
            '- WhatsApp: دعم العملاء'
          ]
        },
        {
          heading: '٥. مشاركة البيانات',
          body: [
            'لا نبيع معلوماتك الشخصية. نشارك البيانات فقط مع مقدمي الخدمات الضروريين لتشغيل المنصة. يتم التعامل مع صور الجسم ومعلومات الصحة كبيانات حساسة ويقتصر الوصول عليها على المسؤولين المخولين فقط.'
          ]
        },
        {
          heading: '٦. أمان البيانات',
          body: [
            'نطبق إجراءات أمنية مناسبة لحماية بياناتك. رغم ذلك، لا توجد طريقة نقل عبر الإنترنت آمنة 100%. نستخدم قواعد أمان Firebase، واتصالات مشفرة، وضوابط وصول لحماية معلوماتك.'
          ]
        },
        {
          heading: '٧. الاحتفاظ بالبيانات وحذفها',
          body: [
            'نحتفظ ببياناتك طالما كان ذلك ضرورياً لتقديم الخدمة والامتثال للقوانين. يمكنك طلب حذف حسابك وبياناتك بالتواصل معنا عبر واتساب. سنحذف البيانات أو نجعلها مجهولة الهوية خلال فترة معقولة، باستثناء ما يتطلبه القانون أو السجلات المالية.'
          ]
        },
        {
          heading: '٨. حقوقك',
          body: [
            'وفقاً لقانون حماية البيانات الشخصية المصري رقم ١٥١ لسنة ٢٠٢٠، لديك الحق في:',
            '- الوصول إلى بياناتك الشخصية',
            '- تصحيح البيانات غير الدقيقة',
            '- طلب حذف بياناتك (مع استثناءات قانونية)',
            '- الاعتراض على بعض عمليات المعالجة',
            '- سحب الموافقة عند الاقتضاء'
          ]
        },
        {
          heading: '٩. تواصل معنا',
          body: [
            'للأسئلة المتعلقة بالخصوصية أو طلبات البيانات، تواصل معنا عبر واتساب: +201132663036'
          ]
        }
      ]
    }
  },
  terms: {
    icon: FileText,
    en: {
      title: 'Terms of Service',
      updated: 'Last updated: October 27, 2026',
      content: [
        {
          heading: '1. Acceptance of Terms',
          body: [
            'By accessing or using Elevate with Malek, you agree to be bound by these Terms of Service and all applicable laws and regulations.'
          ]
        },
        {
          heading: '2. Services',
          body: [
            'We provide online fitness and nutrition coaching services including personalized nutrition plans, training guidance, progress tracking, and AI coaching assistance.'
          ]
        },
        {
          heading: '3. User Accounts',
          body: [
            'You are responsible for maintaining the confidentiality of your account credentials. You must provide accurate information during registration and keep it updated.'
          ]
        },
        {
          heading: '4. Subscriptions & Payments',
          body: [
            'Payments are made manually via InstaPay or Vodafone Cash. You must upload a valid payment receipt for verification. Subscription access is granted only after admin approval and confirmation of payment.'
          ]
        },
        {
          heading: '5. Health Disclaimer',
          body: [
            'Our services are for informational and coaching purposes only. They are not a substitute for professional medical advice, diagnosis, or treatment. Always consult a qualified healthcare provider before starting any diet or exercise program. You are responsible for your own health and safety.'
          ]
        },
        {
          heading: '6. User Content',
          body: [
            'You retain ownership of content you upload (photos, information). By uploading, you grant us permission to use it solely for providing coaching services to you.'
          ]
        },
        {
          heading: '7. Prohibited Activities',
          body: [
            'You may not share your account credentials, redistribute our content, or use the platform for any illegal purpose.'
          ]
        },
        {
          heading: '8. Limitation of Liability',
          body: [
            'To the fullest extent permitted by Egyptian law, we shall not be liable for any indirect, incidental, special, or consequential damages arising from your use of our services.'
          ]
        },
        {
          heading: '9. Governing Law',
          body: [
            'These terms are governed by the laws of the Arab Republic of Egypt. Any disputes shall be resolved in accordance with Egyptian law.'
          ]
        },
        {
          heading: '10. Changes to Terms',
          body: [
            'We reserve the right to modify these terms at any time. Continued use of the service after changes constitutes acceptance.'
          ]
        }
      ]
    },
    ar: {
      title: 'شروط الخدمة',
      updated: 'آخر تحديث: 27 أكتوبر 2026',
      content: [
        {
          heading: '١. قبول الشروط',
          body: [
            'باستخدامك لمنصة Elevate with Malek، فإنك توافق على الالتزام بشروط الخدمة هذه وكافة القوانين المعمول بها.'
          ]
        },
        {
          heading: '٢. الخدمات',
          body: [
            'نقدم خدمات كوتشينج للياقة البدنية والتغذية تشمل خطط غذائية مخصصة، إرشادات تدريبية، متابعة التقدم، وخدمة المدرب الذكي.'
          ]
        },
        {
          heading: '٣. حسابات المستخدمين',
          body: [
            'أنت مسؤول عن الحفاظ على سرية بيانات دخول حسابك. يجب تقديم معلومات صحيحة ودقيقة وتحديثها عند الحاجة.'
          ]
        },
        {
          heading: '٤. الاشتراكات والمدفوعات',
          body: [
            'يتم الدفع يدوياً عبر إنستاباي أو فودافون كاش. يجب رفع إيصال دفع صالح للتحقق. لا يتم تفعيل الاشتراك إلا بعد موافقة المسؤول والتحقق من الدفع.'
          ]
        },
        {
          heading: '٥. تنبيه صحي',
          body: [
            'خدماتنا لأغراض تعليمية وإرشادية فقط، ولا تحل محل استشارة الطبيب المختص أو التشخيص أو العلاج. استشر طبيبك قبل البدء في أي نظام غذائي أو تمرين. أنت مسؤول عن صحتك وسلامتك.'
          ]
        },
        {
          heading: '٦. محتوى المستخدم',
          body: [
            'أنت تملك المحتوى الذي ترفعه (الصور والمعلومات). برفعك له، تمنحنا إذناً لاستخدامه فقط لتقديم خدمات الكوتشينج لك.'
          ]
        },
        {
          heading: '٧. الأنشطة المحظورة',
          body: [
            'يمنع مشاركة بيانات الدخول، أو إعادة توزيع المحتوى، أو استخدام المنصة لأغراض غير قانونية.'
          ]
        },
        {
          heading: '٨. حدود المسؤولية',
          body: [
            'إلى أقصى حد يسمح به القانون المصري، لن نكون مسؤولين عن أي أضرار غير مباشرة أو عرضية أو خاصة ناتجة عن استخدامك للخدمة.'
          ]
        },
        {
          heading: '٩. القانون الواجب التطبيق',
          body: [
            'تخضع هذه الشروط لقوانين جمهورية مصر العربية، ويحسم أي نزاع وفقاً للقانون المصري.'
          ]
        },
        {
          heading: '١٠. تعديل الشروط',
          body: [
            'نحتفظ بحق تعديل هذه الشروط في أي وقت. استمرار استخدام الخدمة بعد التعديل يعني الموافقة عليه.'
          ]
        }
      ]
    }
  },
  refund: {
    icon: RotateCcw,
    en: {
      title: 'Refund Policy',
      updated: 'Last updated: October 27, 2026',
      content: [
        {
          heading: '1. General Policy',
          body: [
            'Since all payments are made manually via InstaPay or Vodafone Cash and our services include customized coaching (personalized nutrition plans), refunds are handled on a case-by-case basis according to the rules below.'
          ]
        },
        {
          heading: '2. Refund Eligibility Rules',
          body: [
            'Our refund policy is based on two main factors: whether the personalized nutrition plan has been delivered, and how much of the subscription period has passed.',
            '',
            '**A) Before the personalized nutrition plan is assigned/delivered:**',
            '- If no nutrition plan has been created or assigned yet and minimal service has been provided, a refund may be considered.',
            '- Any administrative/bank-related fees may be deducted.',
            '',
            '**B) After the personalized nutrition plan has been delivered:**',
            '- If LESS than 50% of the subscription duration has passed: A partial refund may be considered. The value of the custom nutrition plan (creation fee) will be deducted, plus a calculation based on unused days.',
            '- If 50% OR MORE of the subscription duration has passed: No refund will be issued, regardless of usage.',
            '',
            '**C) Additional considerations:**',
            '- If the client has accessed training videos, completed onboarding fully, or actively used the plan, refunds become less likely.',
            '- Once more than half the subscription period has elapsed, the "hard cutoff" applies and no refunds will be granted.'
          ]
        },
        {
          heading: '3. How Refunds Are Calculated',
          body: [
            'For eligible partial refunds after plan delivery (and before 50% elapsed):',
            '- Base calculation: (unused days / total subscription days) x paid amount',
            '- Deduction: A fixed fee for the personalized nutrition plan creation will be subtracted',
            '- The final amount is at the discretion of management based on actual work delivered'
          ]
        },
        {
          heading: '4. How to Request a Refund',
          body: [
            'All refund requests must be made in writing via WhatsApp: +201132663036',
            'Please include: Full name, registered email/phone number, package purchased, payment date, reason for request, and payment receipt.'
          ]
        },
        {
          heading: '5. Important Notes',
          body: [
            '- Refunds (if approved) will be sent manually via the original payment method (InstaPay/Vodafone Cash).',
            '- Processing time depends on availability but we aim to review requests promptly.',
            '- This policy applies to "change of mind" requests. Cases involving our error will be handled separately with priority.',
            '- By purchasing our services, you acknowledge and agree to this refund policy.'
          ]
        }
      ]
    },
    ar: {
      title: 'سياسة الاسترداد',
      updated: 'آخر تحديث: 27 أكتوبر 2026',
      content: [
        {
          heading: '١. سياسة عامة',
          body: [
            'بما أن جميع المدفوعات تتم يدوياً عبر إنستاباي أو فودافون كاش، وأن خدماتنا تشمل كوتشينج مخصص (خطط غذائية مخصصة)، يتم التعامل مع طلبات الاسترداد حسب القواعد التالية.'
          ]
        },
        {
          heading: '٢. شروط الاسترداد',
          body: [
            '**أ) قبل تسليم الخطة الغذائية المخصصة:**',
            '- إذا لم يتم إعداد أو تسليم الخطة الغذائية بعد، يمكن النظر في استرداد كامل مع خصم أي مصاريف بنكية إن وجدت.',
            '',
            '**ب) بعد تسليم الخطة الغذائية المخصصة:**',
            '- إذا مر أقل من ٥٠٪ من مدة الاشتراك: يمكن النظر في استرداد جزئي. يتم خصم رسوم إعداد الخطة الغذائية المخصصة، بالإضافة إلى حساب الأيام المتبقية.',
            '- إذا مر ٥٠٪ أو أكثر من مدة الاشتراك: لا يتم استرداد أي مبلغ، بغض النظر عن استخدام الخدمة.',
            '',
            '**ج) اعتبارات إضافية:**',
            '- إذا تم الوصول للفيديوهات التدريبية أو إكمال التقييم الكامل أو استخدام الخطة فعلياً، تقل فرص قبول الاسترداد.',
            '- بعد مرور نصف مدة الاشتراك يصبح "حد أقصى صارم" ولا يُسمح بالاسترداد.'
          ]
        },
        {
          heading: '٣. كيفية حساب الاسترداد',
          body: [
            '- الحساب الأساسي: (الأيام المتبقية / إجمالي أيام الاشتراك) × المبلغ المدفوع',
            '- يخصم مبلغ ثابت مقابل إعداد الخطة الغذائية المخصصة',
            '- المبلغ النهائي يخضع لتقدير الإدارة بناءً على العمل الفعلي المنجز'
          ]
        },
        {
          heading: '٤. طريقة تقديم الطلب',
          body: [
            'يجب تقديم جميع طلبات الاسترداد كتابياً عبر واتساب: +201132663036',
            'يرجى إرفاق: الاسم الكامل، البريد الإلكتروني/رقم الهاتف المسجل، الباقة، تاريخ الدفع، سبب الطلب، وصورة الإيصال.'
          ]
        },
        {
          heading: '٥. ملاحظات هامة',
          body: [
            '- في حالة الموافقة، يتم الاسترداد يدوياً عبر نفس طريقة الدفع الأصلية (إنستاباي/فودافون كاش).',
            '- يتم مراجعة الطلبات في أقرب وقت ممكن.',
            '- يطبق هذا السياسة على طلبات "تغيير الرأي". أما الحالات الناتجة عن خطأ من جانبنا فتعالج بشكل منفصل.',
            '- بالاشتراك في خدماتنا، فإنك توافق على سياسة الاسترداد هذه.'
          ]
        }
      ]
    }
  }
};

export default function Legal({ type = 'privacy', onBack, onLegal, language = 'ar' }) {
  const lang = language === 'en' ? 'en' : 'ar';
  const section = SECTIONS[type] || SECTIONS.privacy;
  const data = section[lang];
  const Icon = section.icon;
  const isAr = lang === 'ar';
  const legalLinks = [
    ['privacy', isAr ? 'سياسة الخصوصية' : 'Privacy Policy'],
    ['terms', isAr ? 'شروط الخدمة' : 'Terms of Service'],
    ['refund', isAr ? 'سياسة الاسترداد' : 'Refund Policy'],
  ];

  return (
    <div className="legal-page" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="legal-container">
        <a className="legal-back" href="/" onClick={(event) => { event.preventDefault(); onBack?.(); }}>
          <ArrowLeft size={18} />
          <span>{isAr ? 'العودة للرئيسية' : 'Back to Home'}</span>
        </a>

        <header className="legal-header">
          <div className="legal-header-icon">
            <Icon size={28} />
          </div>
          <h1 className="legal-title">{data.title}</h1>
          <p className="legal-updated">{data.updated}</p>
        </header>

        <nav className="legal-nav" aria-label={isAr ? 'مستندات قانونية أخرى' : 'Other legal documents'}>
          {legalLinks.map(([key, label]) => (
            <a
              key={key}
              href={`/${key}`}
              className={key === type ? 'active' : ''}
              aria-current={key === type ? 'page' : undefined}
              onClick={(event) => { event.preventDefault(); onLegal?.(key); }}
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="legal-content">
          {data.content.map((block, idx) => (
            <section key={idx} className="legal-section">
              <h2 className="legal-section-title">{block.heading}</h2>
              <div className="legal-section-body">
                {block.body.map((line, i) => (
                  <p key={i} className={line === '' ? 'legal-spacer' : ''}>
                    {line}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <footer className="legal-footer">
          <p>{isAr ? 'جميع الحقوق محفوظة © Elevate with Malek' : '© Elevate with Malek. All rights reserved.'}</p>
        </footer>
      </div>
    </div>
  );
}
