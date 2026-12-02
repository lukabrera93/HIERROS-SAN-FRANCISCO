import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    let message = error?.message || 'Error inesperado en la aplicación';
    try {
      const parsed = JSON.parse(message);
      if (parsed?.error) {
        message = `Error de Firestore (${parsed.operationType} en ${parsed.path}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-lg p-6 max-w-md w-full text-center">
            <h2 className="text-xl font-bold text-red-600 mb-2">Ocurrió un error</h2>
            <p className="text-sm text-gray-600 mb-4 break-words">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="bg-blue-700 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-800"
            >
              Recargar página
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
