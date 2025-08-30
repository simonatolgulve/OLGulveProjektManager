'use client';

import { useState, useRef, useEffect } from 'react';
import { Button, Row, Col, Card, Modal, Spinner, Alert, Form, Badge } from 'react-bootstrap';

// Type definitions - these should come from @olgulve/shared/types but there's a build issue
interface QAPhoto {
  id: string;
  qaEntryId: string;
  fileUrl: string;
  thumbnailUrl?: string;
  description?: string;
  originalName?: string;
  fileSize?: number;
  mimeType?: string;
  createdAt: string;
  uploadedBy?: {
    id: string;
    name: string;
  };
}

interface PhotoGalleryProps {
  qaEntryId: string;
  photos: QAPhoto[];
  onPhotosUpdated: () => void;
}

export function PhotoGallery({ qaEntryId, photos, onPhotosUpdated }: PhotoGalleryProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<QAPhoto | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [thumbnailUrls, setThumbnailUrls] = useState<Record<string, string>>({});
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    // Validate files
    const validFiles = Array.from(files).filter(file => {
      const isValidType = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type);
      const isValidSize = file.size <= 50 * 1024 * 1024; // 50MB limit
      return isValidType && isValidSize;
    });

    if (validFiles.length === 0) {
      setError('Please select valid image files (JPEG, PNG, WebP) under 50MB each.');
      return;
    }

    if (validFiles.length > 10) {
      setError('Maximum 10 photos can be uploaded at once.');
      return;
    }

    await uploadPhotos(validFiles);
  };

  const uploadPhotos = async (files: File[]) => {
    try {
      setUploading(true);
      setError(null);

      const formData = new FormData();
      files.forEach(file => {
        formData.append('photos', file);
      });

      // Add descriptions (empty for now, could be enhanced with input fields)
      files.forEach(() => {
        formData.append('descriptions', '');
      });

      const response = await fetch(`/api/proxy/qa/entries/${qaEntryId}/photos`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Upload failed');
      }

      const data = await response.json();
      console.log('Photos uploaded successfully:', data);
      
      onPhotosUpdated();
    } catch (err) {
      console.error('Upload error:', err);
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const loadPhotoUrl = async (photo: QAPhoto, thumbnail = false) => {
    const cacheKey = thumbnail ? `thumb_${photo.id}` : photo.id;
    const cacheObject = thumbnail ? thumbnailUrls : photoUrls;
    
    if (cacheObject[cacheKey]) {
      return cacheObject[cacheKey];
    }

    try {
      const params = new URLSearchParams();
      if (thumbnail) params.set('thumbnail', 'true');

      const response = await fetch(`/api/proxy/qa/photos/${photo.id}/url?${params.toString()}`);
      if (!response.ok) throw new Error('Failed to load photo URL');

      const data = await response.json();
      const url = data.url;

      // Cache the URL
      if (thumbnail) {
        setThumbnailUrls(prev => ({ ...prev, [cacheKey]: url }));
      } else {
        setPhotoUrls(prev => ({ ...prev, [cacheKey]: url }));
      }

      return url;
    } catch (err) {
      console.error('Error loading photo URL:', err);
      return null;
    }
  };

  const handlePhotoClick = async (photo: QAPhoto) => {
    setSelectedPhoto(photo);
    setShowModal(true);
    
    // Load full resolution URL if not already cached
    if (!photoUrls[photo.id]) {
      await loadPhotoUrl(photo, false);
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    if (!confirm('Are you sure you want to delete this photo?')) return;

    try {
      setDeletingPhotoId(photoId);
      
      const response = await fetch(`/api/proxy/qa/photos/${photoId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Delete failed');
      }

      onPhotosUpdated();
    } catch (err) {
      console.error('Delete error:', err);
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (date: Date | string) => {
    return new Date(date).toLocaleDateString('da-DK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div>
      {/* Upload Section */}
      <div className="mb-4">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h6 className="mb-0">Photos ({photos.length})</h6>
          <Button 
            variant="primary" 
            size="sm" 
            onClick={handleFileSelect}
            disabled={uploading}
          >
            {uploading ? (
              <>
                <Spinner animation="border" size="sm" className="me-2" />
                Uploading...
              </>
            ) : (
              <>
                <i className="bi bi-camera-fill me-2"></i>
                Add Photos
              </>
            )}
          </Button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*"
          onChange={handleFileChange}
          className="d-none"
        />

        {error && (
          <Alert variant="danger" className="mb-3" dismissible onClose={() => setError(null)}>
            {error}
          </Alert>
        )}
      </div>

      {/* Photos Grid */}
      {photos.length === 0 ? (
        <div className="text-center py-5">
          <i className="bi bi-camera display-1 text-muted"></i>
          <h5 className="mt-3 text-muted">No photos yet</h5>
          <p className="text-muted">Upload photos to document the work completed in this area.</p>
        </div>
      ) : (
        <Row className="g-3">
          {photos.map((photo) => (
            <Col key={photo.id} md={6} lg={4}>
              <Card className="h-100">
                <div 
                  className="position-relative"
                  style={{ cursor: 'pointer', paddingTop: '75%' }} // 4:3 aspect ratio
                  onClick={() => handlePhotoClick(photo)}
                >
                  <PhotoThumbnail 
                    photo={photo} 
                    loadPhotoUrl={loadPhotoUrl}
                    className="position-absolute top-0 start-0 w-100 h-100 object-fit-cover rounded-top"
                  />
                  
                  {/* Overlay with photo info */}
                  <div className="position-absolute bottom-0 start-0 end-0 bg-dark bg-opacity-75 text-white p-2">
                    <div className="d-flex justify-content-between align-items-start">
                      <div className="flex-grow-1 me-2">
                        <div className="small fw-semibold text-truncate">
                          {photo.originalName}
                        </div>
                        <div className="small opacity-75">
                          {photo.fileSize ? formatFileSize(photo.fileSize) : ''}
                        </div>
                      </div>
                      <Button
                        variant="outline-light"
                        size="sm"
                        className="p-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeletePhoto(photo.id);
                        }}
                        disabled={deletingPhotoId === photo.id}
                      >
                        {deletingPhotoId === photo.id ? (
                          <Spinner animation="border" size="sm" />
                        ) : (
                          <i className="bi bi-trash"></i>
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <Card.Body className="p-2">
                  <div className="small text-muted">
                    <i className="bi bi-calendar me-1"></i>
                    {formatDate(photo.createdAt)}
                  </div>
                  {photo.description && (
                    <div className="small mt-1">
                      {photo.description}
                    </div>
                  )}
                </Card.Body>
              </Card>
            </Col>
          ))}
        </Row>
      )}

      {/* Photo Modal */}
      <Modal show={showModal} onHide={() => setShowModal(false)} size="lg" centered>
        <Modal.Header closeButton>
          <Modal.Title>
            {selectedPhoto?.originalName}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-0">
          {selectedPhoto && (
            <div>
              <FullPhotoView 
                photo={selectedPhoto} 
                photoUrl={photoUrls[selectedPhoto.id]}
                loadPhotoUrl={loadPhotoUrl}
              />
              <div className="p-3 border-top">
                <Row>
                  <Col md={6}>
                    <div className="mb-2">
                      <strong>File Size:</strong> {selectedPhoto.fileSize ? formatFileSize(selectedPhoto.fileSize) : 'Unknown'}
                    </div>
                    <div className="mb-2">
                      <strong>Type:</strong> {selectedPhoto.mimeType}
                    </div>
                  </Col>
                  <Col md={6}>
                    <div className="mb-2">
                      <strong>Uploaded:</strong> {formatDate(selectedPhoto.createdAt)}
                    </div>
                  </Col>
                </Row>
                {selectedPhoto.description && (
                  <div className="mt-3">
                    <strong>Description:</strong>
                    <div className="mt-1">{selectedPhoto.description}</div>
                  </div>
                )}
              </div>
            </div>
          )}
        </Modal.Body>
      </Modal>
    </div>
  );
}

// Component for loading and displaying thumbnails
function PhotoThumbnail({ 
  photo, 
  loadPhotoUrl, 
  className 
}: { 
  photo: QAPhoto; 
  loadPhotoUrl: (photo: QAPhoto, thumbnail: boolean) => Promise<string | null>;
  className?: string;
}) {
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadPhotoUrl(photo, true).then(url => {
      setThumbnailUrl(url);
      setLoading(false);
    });
  }, [photo.id]);

  if (loading) {
    return (
      <div className={`d-flex justify-content-center align-items-center bg-light ${className}`}>
        <Spinner animation="border" size="sm" />
      </div>
    );
  }

  return (
    <img 
      src={thumbnailUrl || '/api/placeholder-image'} 
      alt={photo.originalName}
      className={className}
      style={{ objectFit: 'cover' }}
      onError={(e) => {
        e.currentTarget.src = '/api/placeholder-image';
      }}
    />
  );
}

// Component for displaying full-resolution photos in modal
function FullPhotoView({ 
  photo, 
  photoUrl, 
  loadPhotoUrl 
}: { 
  photo: QAPhoto; 
  photoUrl?: string;
  loadPhotoUrl: (photo: QAPhoto, thumbnail: boolean) => Promise<string | null>;
}) {
  const [fullUrl, setFullUrl] = useState<string | null>(photoUrl || null);
  const [loading, setLoading] = useState(!photoUrl);

  useEffect(() => {
    if (!photoUrl) {
      loadPhotoUrl(photo, false).then(url => {
        setFullUrl(url);
        setLoading(false);
      });
    }
  }, [photo.id, photoUrl]);

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ height: '400px' }}>
        <Spinner animation="border" />
      </div>
    );
  }

  return (
    <img 
      src={fullUrl || '/api/placeholder-image'} 
      alt={photo.originalName}
      className="w-100"
      style={{ maxHeight: '70vh', objectFit: 'contain' }}
      onError={(e) => {
        e.currentTarget.src = '/api/placeholder-image';
      }}
    />
  );
}