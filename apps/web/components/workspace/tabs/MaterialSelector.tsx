'use client';

import { useState, useEffect } from 'react';
import { Modal, Button, Form, Table, Badge, Alert, Spinner } from 'react-bootstrap';
// Define PricebookItem locally since shared types don't exist
interface PricebookItem {
  id: string;
  name: string;
  category: string;
  unitPrice: number;
  basePrice: string;
  unit: string;
  unitOfMeasure: string;
  sku: string;
  description?: string;
}

interface MaterialSelectorProps {
  show: boolean;
  onHide: () => void;
  onSelect: (material: PricebookItem) => void;
  selectedCategory?: string;
}

interface PricebookResponse {
  items: PricebookItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function MaterialSelector({ show, onHide, onSelect, selectedCategory }: MaterialSelectorProps) {
  const [materials, setMaterials] = useState<PricebookItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCat, setSelectedCat] = useState(selectedCategory || '');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Fetch categories on mount
  useEffect(() => {
    if (show) {
      fetchCategories();
    }
  }, [show]);

  // Fetch materials when category or search changes
  useEffect(() => {
    if (show) {
      fetchMaterials();
    }
  }, [show, selectedCat, searchTerm, page]);

  const fetchCategories = async () => {
    try {
      const response = await fetch('/api/proxy/pricebook/categories');
      if (!response.ok) throw new Error('Failed to fetch categories');
      
      const data = await response.json();
      setCategories(data.categories || []);
    } catch (err) {
      console.error('Error fetching categories:', err);
      setError('Failed to load categories');
    }
  };

  const fetchMaterials = async () => {
    setLoading(true);
    setError(null);
    
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        pageSize: '10',
        ...(searchTerm && { search: searchTerm }),
        ...(selectedCat && { category: selectedCat })
      });

      const response = await fetch(`/api/proxy/pricebook?${params}`);
      if (!response.ok) throw new Error('Failed to fetch materials');
      
      const data: PricebookResponse = await response.json();
      setMaterials(data.items || []);
      setTotalPages(data.totalPages || 1);
    } catch (err) {
      console.error('Error fetching materials:', err);
      setError('Failed to load materials');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectMaterial = (material: PricebookItem) => {
    onSelect(material);
    onHide();
  };

  const formatPrice = (price: string) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 0
    }).format(parseFloat(price));
  };

  const resetAndClose = () => {
    setSearchTerm('');
    setSelectedCat('');
    setPage(1);
    setError(null);
    onHide();
  };

  return (
    <Modal show={show} onHide={resetAndClose} size="lg">
      <Modal.Header closeButton>
        <Modal.Title>Vælg Materiale</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {/* Search and Filter Controls */}
        <Form className="mb-3">
          <div className="row g-3">
            <div className="col-md-6">
              <Form.Group>
                <Form.Label>Søg materiale</Form.Label>
                <Form.Control
                  type="text"
                  placeholder="Indtast navn, beskrivelse eller SKU..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </Form.Group>
            </div>
            <div className="col-md-6">
              <Form.Group>
                <Form.Label>Kategori</Form.Label>
                <Form.Select
                  value={selectedCat}
                  onChange={(e) => setSelectedCat(e.target.value)}
                >
                  <option value="">Alle kategorier</option>
                  {categories.map(category => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
            </div>
          </div>
        </Form>

        {error && (
          <Alert variant="danger" className="mb-3">
            {error}
          </Alert>
        )}

        {/* Materials Table */}
        {loading ? (
          <div className="text-center py-4">
            <Spinner animation="border" role="status">
              <span className="visually-hidden">Indlæser...</span>
            </Spinner>
          </div>
        ) : (
          <>
            <Table responsive hover>
              <thead>
                <tr>
                  <th>Navn</th>
                  <th>Kategori</th>
                  <th>Enhed</th>
                  <th>Pris</th>
                  <th>SKU</th>
                  <th>Handling</th>
                </tr>
              </thead>
              <tbody>
                {materials.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center text-muted py-4">
                      Ingen materialer fundet
                    </td>
                  </tr>
                ) : (
                  materials.map(material => (
                    <tr key={material.id}>
                      <td>
                        <div>
                          <strong>{material.name}</strong>
                          {material.description && (
                            <div className="text-muted small">
                              {material.description}
                            </div>
                          )}
                        </div>
                      </td>
                      <td>
                        <Badge bg="secondary">{material.category}</Badge>
                      </td>
                      <td>{material.unitOfMeasure}</td>
                      <td>
                        <strong>{formatPrice(material.basePrice)}</strong>
                      </td>
                      <td>
                        <code>{material.sku}</code>
                      </td>
                      <td>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleSelectMaterial(material)}
                        >
                          Vælg
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="d-flex justify-content-between align-items-center mt-3">
                <Button
                  variant="outline-secondary"
                  size="sm"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  ← Forrige
                </Button>
                <span className="text-muted">
                  Side {page} af {totalPages}
                </span>
                <Button
                  variant="outline-secondary"
                  size="sm"
                  disabled={page === totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Næste →
                </Button>
              </div>
            )}
          </>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={resetAndClose}>
          Annuller
        </Button>
      </Modal.Footer>
    </Modal>
  );
}