import { useEffect, useRef, useState } from 'react';
import './App.css';

import amazonLogo from '../Amazon.png';
import fedexLogo from '../Fedex.png';
import googleLogo from '../Google.png';
import nikeLogo from '../Nike.png';

const API_URL = 'https://logo-inspector-backend-production.up.railway.app/analyze';

const demoRailModules = import.meta.glob('../test/*.{png,jpg,jpeg,webp}', {
  eager: true,
  import: 'default',
});

const preferredDemoImages = Object.entries(demoRailModules)
  .map(([path, src]) => {
    const filename = path.split('/').pop() ?? path;

    return {
      id: filename,
      label: filename.replace(/\.[^.]+$/, '').toUpperCase(),
      filename,
      src,
    };
  })
  .sort((left, right) => left.filename.localeCompare(right.filename, undefined, { numeric: true }));

const scrambledDemoImages = [...preferredDemoImages].sort((left, right) => {
  const score = (filename) =>
    [...filename.replace(/\.[^.]+$/, '')].reduce(
      (total, character, index) => total + character.charCodeAt(0) * (index + 17),
      0,
    ) % 211;

  return score(left.filename) - score(right.filename) || left.filename.localeCompare(right.filename);
});

const referenceLogos = [
  {
    id: 'amazon',
    title: 'Amazon',
    caption: 'Smile alignment',
    src: amazonLogo,
  },
  {
    id: 'fedex',
    title: 'FedEx',
    caption: 'Wordmark balance',
    src: fedexLogo,
  },
  {
    id: 'google',
    title: 'Google',
    caption: 'Color edge checks',
    src: googleLogo,
  },
  {
    id: 'nike',
    title: 'Nike',
    caption: 'Swoosh contour review',
    src: nikeLogo,
  },
];

const marqueeSamples = [...scrambledDemoImages, ...scrambledDemoImages];

function releaseBlobUrl(url) {
  if (typeof url === 'string' && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

function formatFileSize(size) {
  if (!size) {
    return 'Ready to inspect';
  }

  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }

  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

export default function LogoInspector() {
  const fileInputRef = useRef(null);
  const viewportRef = useRef(null);
  const contentRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [preparingSample, setPreparingSample] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [activeSampleId, setActiveSampleId] = useState('');
  const [lightboxItem, setLightboxItem] = useState(null);
  const [comparisonPosition, setComparisonPosition] = useState(50);
  const [isJsonOpen, setIsJsonOpen] = useState(false);
  const [viewportScale, setViewportScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState(null);

  useEffect(() => {
    return () => releaseBlobUrl(preview);
  }, [preview]);

  useEffect(() => {
    const updateViewportFit = () => {
      const viewportElement = viewportRef.current;
      const contentElement = contentRef.current;

      if (!viewportElement || !contentElement) {
        return;
      }

      const desktopMode = window.innerWidth >= 1280;

      if (!desktopMode) {
        document.body.classList.remove('desktop-fit-mode');
        setViewportScale(1);
        setScaledHeight(null);
        return;
      }

      const availableWidth = window.innerWidth - 16;
      const availableHeight = window.innerHeight - 16;
      const naturalWidth = contentElement.scrollWidth;
      const naturalHeight = contentElement.scrollHeight;

      if (!naturalWidth || !naturalHeight) {
        return;
      }

      const scale = Math.min(
        1,
        availableWidth / naturalWidth,
        availableHeight / naturalHeight,
      );

      document.body.classList.add('desktop-fit-mode');
      setViewportScale(scale);
      setScaledHeight(Math.ceil(naturalHeight * scale));
    };

    const animationFrame = requestAnimationFrame(updateViewportFit);
    window.addEventListener('resize', updateViewportFit);

    return () => {
      cancelAnimationFrame(animationFrame);
      window.removeEventListener('resize', updateViewportFit);
      document.body.classList.remove('desktop-fit-mode');
    };
  }, [selectedFile, result, error, isJsonOpen, preparingSample, lightboxItem, loading]);

  useEffect(() => {
    if (!lightboxItem) {
      return undefined;
    }

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setLightboxItem(null);
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [lightboxItem]);

  const clearSelection = () => {
    releaseBlobUrl(preview);
    setSelectedFile(null);
    setPreview(null);
    setResult(null);
    setError('');
    setActiveSampleId('');
    setLightboxItem(null);
    setIsJsonOpen(false);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const applySelection = ({ file, previewUrl, sampleId = '' }) => {
    releaseBlobUrl(preview);
    setSelectedFile(file);
    setPreview(previewUrl);
    setResult(null);
    setError('');
    setActiveSampleId(sampleId);
    setLightboxItem(null);
    setComparisonPosition(50);
    setIsJsonOpen(false);
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    applySelection({
      file,
      previewUrl: URL.createObjectURL(file),
    });
  };

  const handleSampleSelect = async (sample) => {
    setPreparingSample(sample.id);
    setError('');

    try {
      const response = await fetch(sample.src);

      if (!response.ok) {
        throw new Error('Unable to load the selected demo sample.');
      }

      const blob = await response.blob();
      const demoFile = new File([blob], sample.filename, { type: blob.type || 'image/png' });

      applySelection({
        file: demoFile,
        previewUrl: sample.src,
        sampleId: sample.id,
      });
    } catch (selectionError) {
      setError(selectionError.message || 'Unable to prepare the selected demo image.');
    } finally {
      setPreparingSample('');
    }
  };

  const handleInspect = async () => {
    if (!selectedFile) {
      setError('Select a demo image or upload a logo capture before running inspection.');
      return;
    }

    setLoading(true);
    setResult(null);
    setError('');
    setComparisonPosition(50);
    setIsJsonOpen(false);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.error || 'Failed to inspect image.');
      }

      setResult(data);
    } catch (inspectionError) {
      setError(inspectionError.message || 'Inspection failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const downloadJson = () => {
    if (!result) {
      return;
    }

    const payload = {
      status: result.status,
      defect_coordinates: result.defect_coordinates,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'inspection_results.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const openResultComparison = () => {
    if (!result?.visual_proof || !preview) {
      return;
    }

    setComparisonPosition(50);
    setLightboxItem({
      mode: 'comparison',
      beforeSrc: preview,
      afterSrc: result.visual_proof,
      beforeAlt: 'Uploaded inspection source image',
      afterAlt: 'Processed inspection result image',
    });
  };

  return (
    <>
      <div
        className={`viewport-shell${viewportScale < 1 ? ' scaled' : ''}`}
        ref={viewportRef}
        style={scaledHeight ? { height: `${scaledHeight}px` } : undefined}
      >
        <div
          className="viewport-content"
          style={viewportScale < 1 ? { transform: `scale(${viewportScale})` } : undefined}
        >
          <div className="app-shell" ref={contentRef}>
            <section className="hero-panel panel">
          <div className="hero-topbar">
            <div className="brand-lockup">
              <div className="brand-mark">L</div>
              <div>
                <p className="brand-title">LOWEN CORP AI PRINT INSPECTION</p>
                <p className="brand-subtitle">Production quality assurance interface</p>
              </div>
            </div>

            <a
              className="doc-pill"
              href="https://www.google.com"
              target="_blank"
              rel="noreferrer"
            >
              Detailed Project Implementation Document
            </a>
          </div>

          <div className="hero-content">
            <div className="hero-copy">
              <h1>Detect defects in printed logos from captured images with proof-ready output</h1>
              <p>
                Upload a printed logo image, analyze print quality, and review visual evidence
                for missing ink, smudges, misalignment, distortion, and color variation.
              </p>
            </div>

            <div className="hero-features">
              <div className="feature-pill">
                <span className="feature-icon">↑</span>
                <span>Image upload + inspection</span>
              </div>
              <div className="feature-pill">
                <span className="feature-icon">◎</span>
                <span>Defect heatmap + scoring</span>
              </div>
              <div className="feature-pill">
                <span className="feature-icon">▤</span>
                <span>Printable QA report</span>
              </div>
            </div>
          </div>
            </section>

            <section className="assumptions-panel panel">
          <div className="section-copy">
            <p className="section-kicker">Demo Assumptions</p>
            <h2>What the current model expects from the images you submit.</h2>
          </div>

          <div className="assumptions-layout">
            <article className="assumption-card">
              <div className="assumption-number">01</div>
              <p>
                Images have to be captured in a 90 degree bird eye view angle for better
                inspection accuracy and clearer geometric comparison.
              </p>
            </article>

            <article className="assumption-card">
              <div className="assumption-number">02</div>
              <p>
                For this demo, only specific logo errors are detected to show how accurate the
                results can be. Given more time, the same workflow can be extended to multiple
                logos.
              </p>
            </article>

            <div className="reference-logo-row">
              {referenceLogos.map((logo) => (
                <article className="reference-logo-card" key={logo.id}>
                  <img src={logo.src} alt={`${logo.title} reference logo`} />
                  <div>
                    <h3>{logo.title}</h3>
                    <p>{logo.caption}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
            </section>

            <section className="workspace-grid">
          <article className="panel workspace-panel">
            <div className="panel-header">
              <div>
                <h2>Upload Inspection Image</h2>
                <p>Add the captured logo image or load one of the prepared demo samples.</p>
              </div>

              <button className="ghost-button" type="button" onClick={clearSelection}>
                Clear
              </button>
            </div>

            <div className="upload-zone">
              <div className="upload-preview-frame">
                {preview ? (
                  <img src={preview} alt="Selected inspection preview" />
                ) : (
                  <div className="empty-state">
                    <span className="empty-state-icon">▣</span>
                    <p>No image selected</p>
                  </div>
                )}
              </div>

              <div className="upload-actions">
                <div className="upload-target">
                  <span className="upload-icon">⇪</span>
                  <p>Drag and drop is optional. Click below to browse a local capture.</p>
                  <p className="upload-meta">PNG, JPG up to 15MB</p>
                </div>

                <input
                  ref={fileInputRef}
                  accept="image/*"
                  className="hidden-input"
                  onChange={handleFileChange}
                  type="file"
                />

                <button
                  className="primary-button secondary"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Upload inspection image
                </button>

                <div className="selection-card">
                  <span className="selection-label">
                    {activeSampleId ? 'Preferred demo selected' : 'Current selection'}
                  </span>
                  <strong>{selectedFile?.name || 'Waiting for image'}</strong>
                  <span>{formatFileSize(selectedFile?.size)}</span>
                </div>
              </div>
            </div>

            {error ? <div className="status-banner error">{error}</div> : null}
          </article>

          <article className="panel workspace-panel">
            <div className="panel-header">
              <div>
                <h2>Inspection Output</h2>
                <p>Review the processed image, inspect defects, and download coordinates as JSON.</p>
              </div>
            </div>

            {loading ? (
              <div className="result-loading">
                <div className="result-loading-visual">
                  <div className="loading-orb loading-orb-left" />
                  <div className="loading-orb loading-orb-right" />
                  <div className="loading-scanline" />
                  <div className="loading-target">
                    <span />
                  </div>
                </div>

                <div className="result-loading-copy">
                  <p className="loading-kicker">Inspection Running</p>
                  <h3>Analyzing {selectedFile?.name || 'selected image'}...</h3>
                  <p>
                    The backend is checking print edges, alignment, fill consistency, and defect
                    coordinates.
                  </p>
                </div>

                <div className="loading-progress">
                  <div className="loading-progress-bar" />
                </div>

                <div className="loading-steps" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            ) : result?.visual_proof ? (
              <div className="result-stack">
                <button
                  className="result-image-button"
                  type="button"
                  onClick={openResultComparison}
                >
                  <img src={result.visual_proof} alt="Inspection result with defects highlighted" />
                  <span className="zoom-hint">View comparison slider</span>
                  <span className="result-cta-badge">Compare before / after</span>
                </button>

                <div className="result-toolbar">
                  <div className="result-stat">
                    <span>Status</span>
                    <strong>{result.status || 'Completed'}</strong>
                  </div>
                  <button className="primary-button" type="button" onClick={openResultComparison}>
                    View result comparison
                  </button>
                  <button
                    className="ghost-button"
                    type="button"
                    onClick={() => setIsJsonOpen((currentValue) => !currentValue)}
                  >
                    {isJsonOpen ? 'Hide JSON' : 'View JSON'}
                  </button>
                  <button className="primary-button" type="button" onClick={downloadJson}>
                    Download defects JSON
                  </button>
                </div>

                {isJsonOpen ? (
                  <pre className="result-json">
                    {JSON.stringify(result.defect_coordinates, null, 2)}
                  </pre>
                ) : null}
              </div>
            ) : (
              <div className="result-placeholder">
                <span className="empty-state-icon">◌</span>
                <h3>No processed output yet</h3>
                <p>Run inspection after selecting an uploaded image or one of the demo samples.</p>
              </div>
            )}
          </article>
            </section>

            <section className="panel sample-panel">
          <div className="panel-header sample-header">
            <div>
              <h2>Preferred demo images for this demo</h2>
              <p>Hover to pause the motion, preview any card, or load a sample into the upload panel.</p>
            </div>
          </div>

          <div className="sample-marquee">
            <div className="sample-track" role="list" aria-label="Preferred demo image samples">
              {marqueeSamples.map((sample, index) => {
              const isActive = sample.id === activeSampleId;
              const isPreparing = sample.id === preparingSample;

              return (
                <article
                  className={`sample-card${isActive ? ' active' : ''}`}
                  key={`${sample.id}-${index}`}
                >
                  <img src={sample.src} alt={`${sample.label} demo sample`} />
                  <div className="sample-card-footer">
                    <button
                      className="sample-action-button sample-action-secondary"
                      onClick={() =>
                        setLightboxItem({
                          src: sample.src,
                          alt: `${sample.label} demo sample preview`,
                        })
                      }
                      type="button"
                    >
                      View image
                    </button>
                    <button
                      className="sample-action-button"
                      disabled={!!preparingSample}
                      onClick={() => handleSampleSelect(sample)}
                      type="button"
                    >
                      {isPreparing ? 'Loading...' : isActive ? 'Selected' : 'Use sample'}
                    </button>
                  </div>
                </article>
              );
              })}
            </div>
          </div>
        </section>

            <div className="action-row">
          <button
            className="primary-button action-button"
            disabled={loading || !!preparingSample || !selectedFile}
            onClick={handleInspect}
            type="button"
          >
            {loading ? 'Generating inspection report...' : 'Generate inspection report'}
          </button>
            </div>
          </div>
        </div>
      </div>

      {lightboxItem ? (
        <div className="lightbox" onClick={() => setLightboxItem(null)} role="presentation">
          <div className="lightbox-dialog" onClick={(event) => event.stopPropagation()}>
            <button
              className="lightbox-close"
              onClick={() => setLightboxItem(null)}
              type="button"
            >
              Close
            </button>
            {lightboxItem.mode === 'comparison' ? (
              <div className="comparison-viewer">
                <div className="comparison-frame">
                  <img
                    className="comparison-image comparison-base"
                    src={lightboxItem.beforeSrc}
                    alt={lightboxItem.beforeAlt}
                  />
                  <div
                    className="comparison-overlay"
                    style={{ clipPath: `inset(0 ${100 - comparisonPosition}% 0 0)` }}
                  >
                    <img
                      className="comparison-image"
                      src={lightboxItem.afterSrc}
                      alt={lightboxItem.afterAlt}
                    />
                  </div>
                  <div
                    className="comparison-divider"
                    style={{ left: `${comparisonPosition}%` }}
                  >
                    <span className="comparison-handle" />
                  </div>
                  <div className="comparison-chip comparison-chip-left">Original</div>
                  <div className="comparison-chip comparison-chip-right">Detected Result</div>
                </div>

                <div className="comparison-controls">
                  <span>Original</span>
                  <input
                    aria-label="Compare original image and processed result"
                    className="comparison-slider"
                    max="100"
                    min="0"
                    onChange={(event) => setComparisonPosition(Number(event.target.value))}
                    type="range"
                    value={comparisonPosition}
                  />
                  <span>Result</span>
                </div>
              </div>
            ) : (
              <img src={lightboxItem.src} alt={lightboxItem.alt} />
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
