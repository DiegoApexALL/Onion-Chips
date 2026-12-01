// Ícones de traço (24×24), desenhados aqui para não depender de biblioteca.
const PATHS = {
  painel: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-4H4zM14 4v4h6V4z',
  ingredientes: 'M12 21c-4.4 0-8-3.1-8-7.5C4 9 8 5 12 3c4 2 8 6 8 10.5 0 4.4-3.6 7.5-8 7.5zM12 21V10M12 14l-3-2M12 12l3-2',
  receitas: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6',
  fechamentos: 'M3 7h18v12H3zM3 11h18M7 15h3M16 4H8l-1 3h10z',
  freelas: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 11l2 2 4-4',
  checklist: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  contagem: 'M8 4h8v3H8zM6 6H5v15h14V6h-1M9 12h6M9 16h4',
  empresas: 'M4 21V5l8-2v18M12 9h8v12M8 8h.01M8 12h.01M8 16h.01M16 13h.01M16 17h.01M2 21h20',
  usuarios: 'M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6zM9.5 12l2 2 3.5-4',
  mais: 'M4 6h16M4 12h16M4 18h16',
  sair: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  mais1: 'M12 5v14M5 12h14',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6L6 18',
  voltar: 'M15 5l-7 7 7 7',
  avancar: 'M9 5l7 7-7 7',
  calendario: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  copo: 'M6 4h12l-1.5 16h-9zM6.5 9h11',
  carteira: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15v-5M3 7h17v4M16 15h4v-4h-4a2 2 0 0 0 0 4z',
  editar: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  lixo: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  sol: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  lua: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  historico: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  loja: 'M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6',
} as const

export type IconName = keyof typeof PATHS

export default function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
