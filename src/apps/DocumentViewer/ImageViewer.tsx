import { useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';

export function ImageViewer(): ReactElement {
  const win = useWin();
  const [zoom, setZoom] = useState(100);
  const src = win.props.src as string;
  return (
    <>
      <div className="toolbar" role="toolbar" aria-label="Image Viewer">
        <button className="btn btn--small" onClick={() => setZoom((z) => Math.max(25, z - 25))} aria-label="Zoom out">
          −
        </button>
        <span style={{ minWidth: 44, textAlign: 'center' }}>{zoom}%</span>
        <button className="btn btn--small" onClick={() => setZoom((z) => Math.min(400, z + 25))} aria-label="Zoom in">
          +
        </button>
        <button className="btn btn--small" onClick={() => setZoom(100)}>
          Fit
        </button>
      </div>
      <div className="page-scroll" style={{ display: 'grid', placeItems: zoom <= 100 ? 'center' : 'start', touchAction: 'pan-x pan-y pinch-zoom' }}>
        <img src={src} alt="" style={zoom === 100 ? { maxWidth: '100%', maxHeight: '100%' } : { width: `${zoom}%`, maxWidth: 'none' }} />
      </div>
    </>
  );
}
