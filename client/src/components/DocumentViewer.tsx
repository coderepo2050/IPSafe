import React, { useState, useEffect, useCallback, useRef } from 'react';
import { FileText, ZoomIn, ZoomOut, RotateCw, Download, X, Maximize } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';

// Configure pdf.js worker — use CDN matching the installed pdfjs-dist version
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface DocumentViewerProps {
  file: File | null;
  filePreview: string | null;
  preloadedFileName?: string;
}

// Reusable PDF renderer component
const PDFRenderer: React.FC<{
  fileSource: string;
  scale: number;
  rotation: number;
}> = ({ fileSource, scale, rotation }) => {
  const [numPages, setNumPages] = useState<number>(0);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const onDocumentLoadSuccess = useCallback(({ numPages: total }: { numPages: number }) => {
    setNumPages(total);
  }, []);

  // Measure container width to compute page scale for fit-to-width
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="h-full w-full overflow-auto" style={{ backgroundColor: '#e8e8e8' }}>
      <Document
        file={fileSource}
        onLoadSuccess={onDocumentLoadSuccess}
        loading={
          <div className="flex items-center justify-center h-full">
            <p className="text-sm text-gray-500">Loading PDF...</p>
          </div>
        }
        error={
          <div className="flex items-center justify-center h-full">
            <p className="text-sm text-red-500">Failed to load PDF.</p>
          </div>
        }
      >
        <div className="flex flex-col items-center py-4 gap-4">
          {Array.from({ length: numPages }, (_, i) => (
            <div key={i} className="shadow-lg" style={{ backgroundColor: '#fff' }}>
              <Page
                pageNumber={i + 1}
                scale={scale}
                rotate={rotation}
                width={containerWidth > 0 ? containerWidth - 48 : undefined}
                renderTextLayer={true}
                renderAnnotationLayer={true}
              />
            </div>
          ))}
        </div>
      </Document>
    </div>
  );
};

export const DocumentViewer: React.FC<DocumentViewerProps> = ({ file, filePreview, preloadedFileName }) => {
  const [scale, setScale] = useState<number>(1.0);
  const [rotation, setRotation] = useState<number>(0);
  const [fileContent, setFileContent] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [modalScale, setModalScale] = useState<number>(1.0);
  const [modalRotation, setModalRotation] = useState<number>(0);

  // Debug logging for modal state
  useEffect(() => {
    console.log('🎬 Modal state changed:', isModalOpen);
  }, [isModalOpen]);

  const changeScale = (offset: number) => {
    setScale(prevScale => Math.min(Math.max(prevScale + offset, 0.5), 3.0));
  };

  const changeModalScale = (offset: number) => {
    setModalScale(prevScale => Math.min(Math.max(prevScale + offset, 0.3), 5.0));
  };

  const rotate = () => {
    setRotation(prevRotation => (prevRotation + 90) % 360);
  };

  const rotateModal = () => {
    setModalRotation(prevRotation => (prevRotation + 90) % 360);
  };

  const downloadFile = () => {
    if (file) {
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  // Helper to detect text file from name extension
  const isTextFileName = (name?: string): boolean => {
    if (!name) return false;
    return /\.(txt|csv|log|md|json|xml|html|htm|yaml|yml|ini|cfg|conf|properties|env|sh|bat|ps1|py|js|ts|java|c|cpp|h|css|sql|rb|go|rs|toml)$/i.test(name);
  };

  // Determine if the current content is a PDF (check type, filename extension, and preview data)
  const isPDF = file?.type === 'application/pdf' ||
    (!file && filePreview?.includes('application/pdf')) ||
    (file?.name?.toLowerCase().endsWith('.pdf'));

  // Determine if the current content is a text file
  const isText = file?.type?.startsWith('text/') ||
    (!file && filePreview?.startsWith('data:text/')) ||
    (!file && !isPDF && isTextFileName(preloadedFileName));

  // Build a stable source for PDFRenderer
  const pdfSource = filePreview || undefined;

  // Reset states when file changes
  useEffect(() => {
    setScale(1.0);
    setRotation(0);
    setFileContent('');
    
    // Load text content for text files
    if (file && file.type.startsWith('text/')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        setFileContent(e.target?.result as string || '');
      };
      reader.readAsText(file);
    }
  }, [file]);

  // Load text content from filePreview for preloaded text files (no File object)
  useEffect(() => {
    if (file || !filePreview || !isText) {
      return;
    }

    // Handle data: URLs
    if (filePreview.startsWith('data:')) {
      const commaIndex = filePreview.indexOf(',');
      if (commaIndex === -1) return;
      const meta = filePreview.substring(0, commaIndex);
      const encoded = filePreview.substring(commaIndex + 1);
      try {
        if (meta.includes(';base64')) {
          setFileContent(atob(encoded));
        } else {
          setFileContent(decodeURIComponent(encoded));
        }
      } catch (e) {
        console.error('Failed to decode text content from data URL:', e);
      }
      return;
    }

    // Handle blob: URLs
    if (filePreview.startsWith('blob:')) {
      fetch(filePreview)
        .then(r => r.text())
        .then(text => setFileContent(text))
        .catch(e => console.error('Failed to load text from blob URL:', e));
    }
  }, [file, filePreview, isText]);

  // Shared controls component
  const ViewerControls = ({ isModal = false }: { isModal?: boolean }) => {
    const currentScale = isModal ? modalScale : scale;
    const changeCurrentScale = isModal ? changeModalScale : changeScale;
    const rotateAction = isModal ? rotateModal : rotate;

    return (
      <div className="flex items-center justify-between px-2 py-1 bg-gray-50 border-b flex-shrink-0 overflow-x-auto gap-2">
        <div className="flex items-center gap-1 shrink-0">
          <Button
            variant="outline"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={() => changeCurrentScale(-0.2)}
            disabled={currentScale <= 0.5}
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </Button>
          <div className="bg-white border rounded px-1.5 py-0.5 min-w-[40px] text-center shrink-0">
            <span className="text-xs font-medium text-gray-700">
              {Math.round(currentScale * 100)}%
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={() => changeCurrentScale(0.2)}
            disabled={currentScale >= (isModal ? 5.0 : 3.0)}
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={rotateAction}
            title="Rotate"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </Button>
        </div>
        
        <div className="flex items-center gap-1 shrink-0">
          {!isModal && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 w-7 p-0"
              onClick={() => {
                setModalScale(1.0);
                setModalRotation(0);
                setIsModalOpen(true);
              }}
              title="Open in full screen"
            >
              <Maximize className="w-3.5 h-3.5" />
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={downloadFile}
            title="Download"
          >
            <Download className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
    );
  };

  // Render modal dialog component
  const renderModal = () => (
    <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
      <DialogContent className="max-w-[100vw] max-h-[100vh] w-[95vw] h-[95vh] p-0 gap-0 bg-white flex flex-col">
        <DialogHeader className="p-3 border-b bg-white shadow-sm flex-shrink-0 relative z-10">
          <div className="flex items-center justify-between w-full">
            <DialogTitle className="flex items-center space-x-3 text-base font-medium text-gray-900">
              <FileText className="w-5 h-5 text-primary" />
              <span className="truncate max-w-[400px]">{file?.name || preloadedFileName || 'Document Preview'}</span>
            </DialogTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsModalOpen(false)}
              className="h-10 w-10 p-0 bg-blue-500 hover:bg-blue-600 border-blue-500 hover:border-blue-600 text-white"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>
        </DialogHeader>
        
        {/* Modal Controls */}
        <ViewerControls isModal={true} />
        
        {/* Full-screen Document Content */}
        <div className="flex-1 overflow-hidden min-h-0 relative" style={{ backgroundColor: '#e8e8e8' }}>
          {isPDF && pdfSource ? (
            <PDFRenderer fileSource={pdfSource} scale={modalScale} rotation={modalRotation} />
          ) : isText && fileContent ? (
            <div className="h-full w-full overflow-auto p-4">
              <div className="bg-white rounded shadow-sm p-6 min-h-full">
                <pre className="whitespace-pre-wrap break-words text-sm leading-relaxed font-mono" style={{ fontSize: `${modalScale * 14}px` }}>
                  {fileContent}
                </pre>
              </div>
            </div>
          ) : ((file?.type?.startsWith('image/')) || (filePreview && filePreview.includes('image/'))) && filePreview ? (
            <div className="h-full w-full flex items-center justify-center overflow-auto">
              <img
                src={filePreview}
                alt={file?.name || preloadedFileName || 'Document preview'}
                style={{
                  transform: `scale(${modalScale}) rotate(${modalRotation}deg)`,
                  transformOrigin: 'center',
                  transition: 'transform 0.3s ease-in-out',
                  maxWidth: '100%',
                  maxHeight: '100%',
                  objectFit: 'contain'
                }}
                className="shadow-lg rounded border bg-white"
              />
            </div>
          ) : (
            <div className="h-full flex items-center justify-center">
              <div className="text-center space-y-3">
                <FileText className="w-12 h-12 mx-auto text-muted-foreground" />
                <p className="text-base font-medium text-muted-foreground">Full screen preview not available</p>
                <p className="text-sm text-muted-foreground">This document type doesn't support modal viewing</p>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );

  // If we have filePreview but no file (e.g., preloaded document), display it
  if (!file && filePreview) {
    return (
      <>
        <div className="h-full flex flex-col">
          <ViewerControls />
          
          <div className="flex-1 min-h-0 overflow-hidden" style={{ backgroundColor: '#e8e8e8' }}>
            {isPDF && pdfSource ? (
              <PDFRenderer fileSource={pdfSource} scale={scale} rotation={rotation} />
            ) : isText && fileContent ? (
              <div className="h-full w-full overflow-auto p-2">
                <div className="bg-white rounded shadow-sm p-4 min-h-full">
                  <pre className="whitespace-pre-wrap break-words text-sm leading-relaxed font-mono">
                    {fileContent}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="h-full w-full flex items-center justify-center overflow-auto">
                <img
                  src={filePreview}
                  alt="Document preview"
                  style={{
                    transform: `scale(${scale}) rotate(${rotation}deg)`,
                    transformOrigin: 'center',
                    transition: 'transform 0.3s ease-in-out',
                    maxWidth: '100%',
                    maxHeight: '100%',
                    objectFit: 'contain'
                  }}
                  className="shadow-sm rounded border bg-white"
                />
              </div>
            )}
          </div>
        </div>
        {renderModal()}
      </>
    );
  }

  if (!file) {
    return (
      <div className="h-full flex items-center justify-center p-4 text-center">
        <div className="space-y-3">
          <FileText className="w-12 h-12 mx-auto text-muted-foreground" />
          <div>
            <p className="text-base font-medium text-muted-foreground">No document selected</p>
            <p className="text-sm text-muted-foreground">Upload a document to preview</p>
          </div>
        </div>
      </div>
    );
  }

  // Helper functions for non-PDF viewers
  function renderImageViewer() {
    return (
      <div className="h-full w-full flex items-center justify-center overflow-auto">
        {filePreview && file && (
          <img
            src={filePreview}
            alt={file.name}
            style={{
              transform: `scale(${scale}) rotate(${rotation}deg)`,
              transformOrigin: 'center',
              transition: 'transform 0.3s ease-in-out',
              maxWidth: '100%',
              maxHeight: '100%',
              objectFit: 'contain'
            }}
            className="shadow-sm rounded border bg-white"
          />
        )}
      </div>
    );
  }

  function renderTextViewer() {
    return (
      <div className="h-full w-full overflow-auto p-2">
        <div className="bg-white rounded shadow-sm p-4 min-h-full">
          <pre className="whitespace-pre-wrap break-words text-sm leading-relaxed font-mono">
            {fileContent || 'Loading...'}
          </pre>
        </div>
      </div>
    );
  }

  function renderUnsupportedFile() {
    return (
      <div className="h-full flex items-center justify-center p-4 text-center">
        <div className="space-y-3">
          <FileText className="w-12 h-12 mx-auto text-muted-foreground" />
          <div>
            <p className="text-base font-medium text-muted-foreground">Preview not available</p>
            <p className="text-sm text-muted-foreground">
              {file?.name ? `${file.name} - ` : ''}This file type cannot be previewed
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Main Document Viewer */}
      <div className="h-full flex flex-col">
        <ViewerControls />
        
        <div className="flex-1 min-h-0 overflow-hidden" style={{ backgroundColor: '#e8e8e8' }}>
          {file?.type === 'application/pdf' && pdfSource ? (
            <PDFRenderer fileSource={pdfSource} scale={scale} rotation={rotation} />
          ) : file?.type.startsWith('image/') ? (
            renderImageViewer()
          ) : file?.type.startsWith('text/') ? (
            renderTextViewer()
          ) : (
            renderUnsupportedFile()
          )}
        </div>
      </div>

      {/* Modal for full-screen document viewing */}
      {renderModal()}
    </>
  );
};