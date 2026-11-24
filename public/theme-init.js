try {
  var savedTheme = localStorage.getItem('elevate-theme');
  document.documentElement.dataset.theme =
    savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'dark';
  // Apply language direction BEFORE first paint/stylesheet, so the layout
  // never mirrors LTR<->RTL after load. That late flip was the 0.68 CLS
  // culprit (the whole page jumped horizontally once React mounted).
  var savedLang = localStorage.getItem('elevate-language') || 'en';
  document.documentElement.lang = savedLang;
  document.documentElement.dir = savedLang === 'ar' ? 'rtl' : 'ltr';
} catch (e) {
  document.documentElement.dataset.theme = 'dark';
}
