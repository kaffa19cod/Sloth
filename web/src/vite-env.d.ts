/// <reference types="vite/client" />

interface Window {
  /** Lo que da la ventana de La Fábrica (electron/preload.ts). En un navegador no está. */
  lafabrica?: import('../../shared/types').PuenteFabrica
}
