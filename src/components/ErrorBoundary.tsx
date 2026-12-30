import React from 'react';
import { PawMark } from './PawMark';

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
    let friendly = 'Ocurrió un inconveniente inesperado al mostrar esta sección.';
    if (error.message.includes('Quota exceeded')) {
      friendly =
        'Se alcanzó el límite diario gratuito de la base de datos. Volvé a intentarlo después de la renovación diaria.';
    } else if (error.message.includes('Missing or insufficient permissions')) {
      friendly =
        'No tenés permisos para realizar esta acción o tu sesión venció. Iniciá sesión nuevamente.';
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error) {
    console.error('HUELLITAS ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FFFBF6] text-[#26201D] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E8D9C8] rounded-3xl p-8 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E0F4F1] text-[#0E6E68] flex items-center justify-center mb-5">
              <PawMark className="w-7 h-7" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-[#0E6E68] mb-3">
              HUELLITAS necesita recargar
            </h1>
            <p className="text-sm text-[#63564E] leading-relaxed mb-6">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-3 rounded-xl bg-[#0E6E68] text-white text-sm font-medium hover:bg-[#0A5652] transition-colors cursor-pointer"
            >
              Recargar HUELLITAS
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
