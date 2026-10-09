import React from 'react';

// Catches render-time crashes anywhere below it and shows a friendly,
// bilingual recovery state instead of a blank white page.
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Uncaught UI error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="app-shell" data-dir="ltr">
          <main className="section" style={{ minHeight: '70vh', display: 'grid', placeItems: 'center' }}>
            <div className="empty-state-box" style={{ maxWidth: '520px' }}>
              <p style={{ fontSize: '2rem', margin: 0 }} aria-hidden="true">!</p>
              <p>
                <strong>Something went wrong / حدث خطأ ما</strong>
              </p>
              <p>Please refresh the page to continue. Your saved data is safe. / يرجى تحديث الصفحة للمتابعة. بياناتك المحفوظة آمنة.</p>
              <button
                className="primary-action compact"
                type="button"
                onClick={() => window.location.reload()}
              >
                Refresh / تحديث
              </button>
            </div>
          </main>
        </div>
      );
    }
    return this.props.children;
  }
}
