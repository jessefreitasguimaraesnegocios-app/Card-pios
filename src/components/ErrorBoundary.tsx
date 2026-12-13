import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Ocorreu um erro inesperado.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendlyDetail = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendlyDetail = `${parsed.error} (${parsed.operationType || 'operação'} em ${parsed.path || 'banco'})`;
        }
      } catch {
        // Not JSON
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F7F6F2] p-6 text-[#161816]">
          <div className="max-w-lg w-full bg-white border border-black/10 rounded-xl p-8">
            <h1 className="font-display text-2xl font-semibold mb-3">
              Não foi possível concluir a ação
            </h1>
            <p className="text-sm text-[#5C5E5A] mb-6 leading-relaxed">
              {friendlyDetail}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-tactile px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#16382C]"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
