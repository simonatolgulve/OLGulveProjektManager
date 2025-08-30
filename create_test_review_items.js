#!/usr/bin/env node

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function createTestReviewItems() {
  console.log('Creating test review items...');

  const sampleItems = [
    {
      type: 'ROOM_DETECTION',
      title: 'Usikker rumidentifikation i gulvplan',
      description: 'AI detekterede rum med lav tillid - kræver manuel verifikation af rumtype og grænser',
      confidence: 65,
      aiSuggestion: 'Foreslået: Ændre "Andet rum" til "Soveværelse" baseret på størrelse (12m²) og placering ved vindue',
      source: 'AI Vision Analysis - Gulvplan_Villa_2024.pdf',
      priority: 'HIGH',
      metadata: {
        suggestedRoomName: 'Soveværelse 1',
        suggestedRoomType: 'BEDROOM',
        suggestedArea: 12.3,
        originalDetection: 'OTHER',
        confidence_factors: {
          size_match: 0.8,
          position_match: 0.7,
          shape_match: 0.5
        }
      }
    },
    {
      type: 'MEASUREMENT',
      title: 'Unøjagtige målinger detekteret',
      description: 'AI detekterede potentielle målingsfejl der kræver verifikation - mulig skalafejl i dokument',
      confidence: 45,
      aiSuggestion: 'Foreslået: Korriger areal fra 120m² til 96m² baseret på gennemsnitlige rumstørrelser',
      source: 'AI Measurement Analysis - Erhvervslokal_plan.pdf',
      priority: 'HIGH',
      metadata: {
        originalArea: 120,
        suggestedArea: 96,
        scaleFactor: 0.8,
        measurement_confidence: 0.45,
        discrepancy_type: 'scale_error'
      }
    },
    {
      type: 'MATERIAL_CLASSIFICATION',
      title: 'Usikker materialeidentifikation',
      description: 'Gulvmateriale kunne ikke klassificeres med tilstrækkelig sikkerhed baseret på tekstur og farve',
      confidence: 58,
      aiSuggestion: 'Foreslået: Klassificer som "Laminat parket" baseret på tekstur mønstre og neutral farvetone',
      source: 'AI Material Recognition - Lejlighed_plan.pdf',
      priority: 'MEDIUM',
      metadata: {
        suggestedMaterial: 'Laminat parket',
        alternativeMaterials: ['Engineered wood', 'Vinyl planks', 'Luxury vinyl tile'],
        confidence_breakdown: {
          texture_match: 0.6,
          color_match: 0.55,
          pattern_match: 0.58
        }
      }
    },
    {
      type: 'OBJECT_DETECTION',
      title: 'Uidentificerede objekter i rum',
      description: 'Flere objekter i rummet kunne ikke klassificeres - kan påvirke gulvlægning',
      confidence: 42,
      aiSuggestion: 'Foreslået: Identificer som "Bygningsinstallationer" - kræver speciel hensyntagen ved gulvlægning',
      source: 'AI Object Detection - Renovering_kælder.pdf',
      priority: 'MEDIUM',
      metadata: {
        detected_objects: [
          { type: 'unknown', confidence: 0.3, location: 'corner_nw' },
          { type: 'possible_pipe', confidence: 0.5, location: 'wall_east' },
          { type: 'electrical_box', confidence: 0.8, location: 'wall_south' }
        ],
        room_impact: 'flooring_constraints'
      }
    },
    {
      type: 'DOCUMENT',
      title: 'Dårlig dokumentkvalitet',
      description: 'Lav opløsning eller dårlig scanning kvalitet påvirker AI analyse præcision',
      confidence: 38,
      aiSuggestion: 'Foreslået: Anmod om højere opløsning scan eller bedre belysning for genanalyse',
      source: 'Document Quality Assessment - blurry_floorplan.pdf',
      priority: 'LOW',
      metadata: {
        quality_issues: {
          resolution: 'low',
          contrast: 'poor',
          noise_level: 'high',
          text_clarity: 'illegible'
        },
        recommended_dpi: 300,
        current_estimated_dpi: 150
      }
    }
  ];

  try {
    const createdItems = [];
    for (const itemData of sampleItems) {
      const item = await prisma.reviewItem.create({
        data: {
          type: itemData.type,
          title: itemData.title,
          description: itemData.description,
          confidence: itemData.confidence,
          aiSuggestion: itemData.aiSuggestion,
          source: itemData.source,
          priority: itemData.priority,
          metadata: itemData.metadata
        }
      });
      createdItems.push(item);
      console.log(`Created review item: ${item.title}`);
    }

    console.log(`\nSuccessfully created ${createdItems.length} test review items!`);
    return createdItems;
  } catch (error) {
    console.error('Error creating test review items:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

createTestReviewItems()
  .then(() => {
    console.log('Test data creation completed!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Failed to create test data:', error);
    process.exit(1);
  });