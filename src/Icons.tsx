import type { CSSProperties } from 'react'

const paths: Record<string, React.ReactNode> = {
  image: <><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 5 5"/></>,
  upload: <><path d="M12 16V4m-5 5 5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/></>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.2 2c-1.1.9-1.7 1.3-1.7 3m0 3h.01"/></>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></>,
  sliders: <><path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 5 9 5 9-5"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  file: <><path d="M6 3h8l5 5v13H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v6h5M8 14h7m-7 3h5"/></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></>,
  trash: <><path d="M4 7h16m-11 0V4h6v3M7 7l1 14h8l1-14m-7 4v6m4-6v6"/></>,
  spark: <><path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Z"/></>,
}
export function Icon({ name, size = 20, style }: { name: string; size?: number; style?: CSSProperties }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>{paths[name]}</svg>
}
export function BrandMark() {
  return <span className="brand-mark"><Icon name="image" size={25}/></span>
}
export function UploadArt() {
  return <svg className="upload-art" viewBox="0 0 220 142" fill="none" aria-hidden="true">
    <ellipse cx="108" cy="126" rx="72" ry="9" fill="#dedbf8" opacity=".65"/>
    <g transform="rotate(-13 85 67)"><rect x="35" y="24" width="100" height="90" rx="13" fill="#dedbff" stroke="#a79bf3" strokeWidth="1.5"/><path d="M46 38h78" stroke="#b5aaf7" strokeWidth="2" strokeLinecap="round"/></g>
    <g transform="rotate(8 119 75)"><rect x="66" y="27" width="106" height="91" rx="13" fill="white" stroke="#8e7ded" strokeWidth="1.7"/><rect x="76" y="37" width="86" height="62" rx="7" fill="#edeaff"/><circle cx="140" cy="53" r="7" fill="#a99afa"/><path d="m76 87 22-25 23 24 14-15 27 24v4H76V87Z" fill="#a799f4"/><path d="m76 93 23-19 24 25H76v-6Z" fill="#7764e6"/><path d="M83 108h36" stroke="#c5baf7" strokeWidth="3" strokeLinecap="round"/></g>
    <circle cx="163" cy="105" r="20" fill="#5b48e8" stroke="white" strokeWidth="3"/>
    <path d="M163 113V98m-6 6 6-6 6 6" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="m184 24 2.2 6.4 6.3 2.2-6.3 2.2-2.2 6.3-2.2-6.3-6.3-2.2 6.3-2.2L184 24Z" fill="#aa99f8"/>
    <path d="m27 82 1.5 4.4 4.5 1.6-4.5 1.5L27 94l-1.5-4.5L21 88l4.5-1.6L27 82Z" fill="#b9aff5"/>
    <circle cx="48" cy="14" r="3" fill="#c0b6fa"/><circle cx="193" cy="74" r="3" fill="#b7aaf4"/>
  </svg>
}
