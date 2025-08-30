import { PrismaClient, DocumentStatus } from '@prisma/client';
import * as crypto from 'crypto';

const prisma = new PrismaClient();

// Utility functions
function getRandomElement<T>(array: T[]): T {
  return array[Math.floor(Math.random() * array.length)];
}

function getRandomElements<T>(array: T[], count: number): T[] {
  const shuffled = [...array].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, count);
}

function getRandomDate(startDate: Date, endDate: Date): Date {
  return new Date(startDate.getTime() + Math.random() * (endDate.getTime() - startDate.getTime()));
}

function generateFileSize(mimeType: string): number {
  const baseSizes = {
    'application/pdf': [500000, 15000000], // 500KB - 15MB
    'image/jpeg': [200000, 5000000],      // 200KB - 5MB  
    'image/png': [300000, 8000000],       // 300KB - 8MB
    'image/tiff': [1000000, 25000000],    // 1MB - 25MB
    'application/vnd.ms-excel': [50000, 2000000], // 50KB - 2MB
    'text/plain': [5000, 100000],         // 5KB - 100KB
  };

  const [min, max] = baseSizes[mimeType as keyof typeof baseSizes] || [100000, 1000000];
  return Math.floor(min + Math.random() * (max - min));
}

function generateUploadPath(filename: string): string {
  const year = new Date().getFullYear();
  const month = String(new Date().getMonth() + 1).padStart(2, '0');
  const hash = crypto.randomBytes(8).toString('hex');
  return `uploads/${year}/${month}/${hash}/${filename}`;
}

export async function seedDocumentsAndAI() {
  console.log('🌱 Seeding documents and AI results...');

  // Get existing projects and users
  const projects = await prisma.project.findMany();
  const users = await prisma.user.findMany();

  if (projects.length === 0 || users.length === 0) {
    console.warn('⚠️  No projects or users found. Please run previous seeds first.');
    return;
  }

  console.log(`📋 Found ${projects.length} projects to associate documents with`);

  // Document types and their properties
  const documentTypes = [
    {
      type: 'floor_plan',
      extensions: ['pdf', 'dwg', 'png', 'jpg'],
      mimeTypes: ['application/pdf', 'image/png', 'image/jpeg', 'image/tiff'],
      namePatterns: [
        'Gulvplan_{project}_{room}.pdf',
        'Teknisk_tegning_{area}m2.dwg',
        'Plantegning_{building}_plan.pdf',
        'Grundplan_{level}_etage.pdf'
      ]
    },
    {
      type: 'measurement_sheet',
      extensions: ['xlsx', 'pdf', 'txt'],
      mimeTypes: ['application/vnd.ms-excel', 'application/pdf', 'text/plain'],
      namePatterns: [
        'Opmåling_{project}_{date}.xlsx',
        'Kvadratmeter_oversigt.pdf',
        'Måleark_{room_type}.xlsx',
        'Områder_specificationer.txt'
      ]
    },
    {
      type: 'photo_documentation',
      extensions: ['jpg', 'png', 'tiff'],
      mimeTypes: ['image/jpeg', 'image/png', 'image/tiff'],
      namePatterns: [
        'Eksisterende_gulv_{room}_{timestamp}.jpg',
        'Undergulv_tilstand_{area}.png',
        'Foto_dokumentation_{sequence}.jpg',
        'Før_billeder_{project}.jpg'
      ]
    },
    {
      type: 'specification',
      extensions: ['pdf', 'xlsx'],
      mimeTypes: ['application/pdf', 'application/vnd.ms-excel'],
      namePatterns: [
        'Gulv_specifikationer_{materials}.pdf',
        'Kravspecifikation_{project_type}.pdf',
        'Tekniske_krav_{area}.xlsx'
      ]
    },
    {
      type: 'quote_request',
      extensions: ['pdf', 'txt'],
      mimeTypes: ['application/pdf', 'text/plain'],
      namePatterns: [
        'Tilbudsanmodning_{company}.pdf',
        'Forespørgsel_{project_type}.txt',
        'Prisanmodning_{area}m2.pdf'
      ]
    }
  ];

  // Generate documents for each project
  const documents = [];
  const aiAnalysisResults = [];

  for (const project of projects) {
    // Each project gets 2-8 documents
    const docCount = 2 + Math.floor(Math.random() * 7);
    const projectCreatedDate = new Date(project.createdAt);
    const projectArea = Math.floor(100 + Math.random() * 1000); // Estimated project area
    
    for (let i = 0; i < docCount; i++) {
      const docType = getRandomElement(documentTypes);
      const extension = getRandomElement(docType.extensions);
      const mimeType = getRandomElement(docType.mimeTypes);
      const uploader = getRandomElement(users);
      
      // Generate realistic filename
      const namePattern = getRandomElement(docType.namePatterns);
      const originalName = namePattern
        .replace('{project}', project.name.split(' - ')[0].substring(0, 10))
        .replace('{room}', getRandomElement(['kontor', 'lager', 'reception', 'mødelokale', 'gang']))
        .replace('{area}', projectArea.toString())
        .replace('{building}', getRandomElement(['A', 'B', 'C', 'hovedbygning']))
        .replace('{level}', getRandomElement(['1', '2', '3', 'stue', 'kælder']))
        .replace('{date}', new Date().toISOString().split('T')[0])
        .replace('{room_type}', getRandomElement(['kontorrum', 'lagerrum', 'gangarealer']))
        .replace('{timestamp}', Date.now().toString().slice(-6))
        .replace('{sequence}', (i + 1).toString().padStart(3, '0'))
        .replace('{materials}', getRandomElement(['parket', 'vinyl', 'epoxy', 'laminat']))
        .replace('{project_type}', project.projectType || 'standard')
        .replace('{company}', project.name.split(' - ')[0]);

      const filename = `${crypto.randomUUID()}.${extension}`;
      const fileSize = generateFileSize(mimeType);
      const uploadPath = generateUploadPath(originalName);
      
      // Document status based on creation time
      const daysSinceCreated = Math.floor((Date.now() - projectCreatedDate.getTime()) / (1000 * 60 * 60 * 24));
      const status = daysSinceCreated > 30 ? 
        getRandomElement(['PROCESSED', 'PROCESSED', 'PROCESSED', 'FAILED'] as DocumentStatus[]) :
        getRandomElement(['PENDING', 'PROCESSING', 'PROCESSED', 'PROCESSED'] as DocumentStatus[]);

      const documentCreatedAt = getRandomDate(projectCreatedDate, new Date());
      const updatedAt = getRandomDate(documentCreatedAt, new Date());
      const lastAccessedAt = Math.random() > 0.3 ? getRandomDate(documentCreatedAt, new Date()) : null;
      const accessCount = lastAccessedAt ? Math.floor(Math.random() * 20) : 0;

      const document = {
        filename,
        originalName,
        mimeType,
        fileSize,
        status,
        uploadPath,
        uploaderId: uploader.id,
        projectId: project.id,
        createdAt: documentCreatedAt,
        updatedAt,
        lastAccessedAt,
        accessCount,
        metadata: generateDocumentMetadata(docType.type, projectArea, mimeType)
      };

      documents.push(document);

      // Generate AI analysis results for processed documents
      if (status === 'PROCESSED' && (docType.type === 'floor_plan' || docType.type === 'photo_documentation')) {
        const confidence = 0.75 + Math.random() * 0.24; // 75% - 99%
        const processingTime = Math.floor(Math.random() * 30000) + 5000; // 5-35 seconds

        const aiResult = {
          documentId: null, // Will be set after document creation
          analysisType: docType.type === 'floor_plan' ? 'FLOOR_PLAN_ANALYSIS' : 'DAMAGE_ASSESSMENT',
          confidence,
          processingTimeMs: processingTime,
          results: generateAIResults(docType.type, projectArea, confidence),
          metadata: generateAIMetadata(docType.type, confidence),
          createdAt: getRandomDate(updatedAt, new Date()),
          projectId: project.id
        };

        aiAnalysisResults.push(aiResult);
      }
    }
  }

  // Insert documents in batches
  console.log(`📄 Creating ${documents.length} documents...`);
  const batchSize = 25;
  const createdDocuments = [];

  for (let i = 0; i < documents.length; i += batchSize) {
    const batch = documents.slice(i, i + batchSize);
    for (const docData of batch) {
      try {
        const createdDoc = await prisma.document.create({ data: docData });
        createdDocuments.push(createdDoc);
      } catch (error) {
        console.warn(`⚠️  Failed to create document ${docData.originalName}:`, error.message);
      }
    }
    console.log(`✓ Created document batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(documents.length / batchSize)}`);
  }

  // Link AI results to created documents
  let aiResultsCreated = 0;
  const documentsWithAI = createdDocuments.filter(doc => 
    doc.status === 'PROCESSED' && 
    (doc.originalName.includes('plan') || doc.originalName.includes('billeder') || doc.originalName.includes('Foto'))
  );

  for (let i = 0; i < Math.min(aiAnalysisResults.length, documentsWithAI.length); i++) {
    const aiResult = aiAnalysisResults[i];
    const document = documentsWithAI[i];
    
    try {
      await prisma.aIAnalysisResult.create({
        data: {
          ...aiResult,
          documentId: document.id
        }
      });
      aiResultsCreated++;
    } catch (error) {
      console.warn(`⚠️  Failed to create AI analysis result:`, error.message);
    }
  }

  // Generate some additional standalone documents (uploaded but not linked to projects)
  const standaloneDocuments = [];
  for (let i = 0; i < 15; i++) {
    const docType = getRandomElement(documentTypes);
    const extension = getRandomElement(docType.extensions);
    const mimeType = getRandomElement(docType.mimeTypes);
    const uploader = getRandomElement(users);
    
    const originalName = `Generelt_dokument_${i + 1}.${extension}`;
    const filename = `${crypto.randomUUID()}.${extension}`;
    const fileSize = generateFileSize(mimeType);
    const uploadPath = generateUploadPath(originalName);
    
    const createdAt = getRandomDate(new Date('2024-01-01'), new Date());
    
    standaloneDocuments.push({
      filename,
      originalName,
      mimeType,
      fileSize,
      status: getRandomElement(['PENDING', 'PROCESSING', 'PROCESSED'] as DocumentStatus[]),
      uploadPath,
      uploaderId: uploader.id,
      projectId: null,
      createdAt,
      updatedAt: getRandomDate(createdAt, new Date()),
      metadata: generateDocumentMetadata(docType.type, 0, mimeType)
    });
  }

  for (const docData of standaloneDocuments) {
    try {
      await prisma.document.create({ data: docData });
      createdDocuments.push(docData as any);
    } catch (error) {
      console.warn(`⚠️  Failed to create standalone document:`, error.message);
    }
  }

  console.log(`✓ Created ${createdDocuments.length} total documents`);
  console.log(`✓ Created ${aiResultsCreated} AI analysis results`);

  return { documents: createdDocuments, aiResults: aiResultsCreated };
}

function generateDocumentMetadata(docType: string, area: number, mimeType: string) {
  const baseMetadata = {
    documentType: docType,
    uploadSource: 'web_interface',
    fileCategory: docType,
    indexed: true,
    searchable: mimeType.startsWith('text/') || mimeType === 'application/pdf'
  };

  switch (docType) {
    case 'floor_plan':
      return {
        ...baseMetadata,
        estimatedArea: area,
        scale: getRandomElement(['1:100', '1:50', '1:200']),
        drawingType: getRandomElement(['architectural', 'technical', 'concept']),
        layers: Math.floor(Math.random() * 8) + 3,
        dimensions: `${Math.floor(area / 15)} x ${Math.floor(area / 20)}`,
        rooms: Math.floor(Math.random() * 12) + 3
      };
      
    case 'photo_documentation':
      return {
        ...baseMetadata,
        imageCount: Math.floor(Math.random() * 15) + 1,
        resolution: getRandomElement(['1920x1080', '2560x1440', '3840x2160']),
        captureDevice: getRandomElement(['smartphone', 'camera', 'tablet']),
        location: getRandomElement(['indoor', 'outdoor']),
        lighting: getRandomElement(['natural', 'artificial', 'mixed'])
      };
      
    case 'measurement_sheet':
      return {
        ...baseMetadata,
        totalArea: area,
        roomCount: Math.floor(Math.random() * 8) + 2,
        measurementMethod: getRandomElement(['laser', 'tape', 'digital']),
        accuracy: getRandomElement(['±1cm', '±2cm', '±0.5cm']),
        units: 'metric'
      };
      
    default:
      return baseMetadata;
  }
}

function generateAIResults(docType: string, area: number, confidence: number) {
  if (docType === 'floor_plan') {
    return {
      detectedRooms: generateRoomDetections(area, confidence),
      totalArea: area * (0.9 + Math.random() * 0.2), // ±10% variation
      floorTypes: generateFloorTypeDetections(confidence),
      dimensions: {
        length: Math.sqrt(area) * (1.2 + Math.random() * 0.6),
        width: Math.sqrt(area) * (0.8 + Math.random() * 0.4),
        totalSquareMeters: area
      },
      analysisDetails: {
        wallsDetected: Math.floor(Math.random() * 15) + 8,
        doorsDetected: Math.floor(Math.random() * 8) + 2,
        windowsDetected: Math.floor(Math.random() * 10) + 3,
        obstacles: Math.floor(Math.random() * 5)
      }
    };
  } else {
    // Photo documentation analysis
    return {
      conditionAssessment: generateConditionAssessment(confidence),
      damageDetection: generateDamageDetection(confidence),
      materialIdentification: generateMaterialIdentification(confidence),
      recommendations: generateRecommendations(),
      estimatedRepairCost: Math.floor((Math.random() * 50000) + 10000)
    };
  }
}

function generateRoomDetections(totalArea: number, confidence: number) {
  const roomTypes = ['kontor', 'mødelokale', 'reception', 'gang', 'lagerrum', 'teknikrum', 'toilet'];
  const roomCount = Math.floor(Math.random() * 6) + 3;
  const rooms = [];
  
  let remainingArea = totalArea;
  
  for (let i = 0; i < roomCount; i++) {
    const isLast = i === roomCount - 1;
    const roomArea = isLast ? remainingArea : 
      Math.floor((remainingArea / (roomCount - i)) * (0.5 + Math.random()));
    
    rooms.push({
      id: `room_${i + 1}`,
      type: getRandomElement(roomTypes),
      area: roomArea,
      confidence: confidence * (0.9 + Math.random() * 0.1),
      measurements: {
        length: Math.sqrt(roomArea) * (1.1 + Math.random() * 0.8),
        width: Math.sqrt(roomArea) * (0.9 + Math.random() * 0.6)
      },
      features: getRandomElements(['window', 'door', 'electrical_outlet', 'heating', 'ventilation'], 
                                Math.floor(Math.random() * 3) + 1)
    });
    
    remainingArea = Math.max(0, remainingArea - roomArea);
  }
  
  return rooms;
}

function generateFloorTypeDetections(confidence: number) {
  const floorTypes = ['vinyl', 'laminat', 'parket', 'fliser', 'tæppe', 'beton'];
  const detectedTypes = getRandomElements(floorTypes, Math.floor(Math.random() * 3) + 1);
  
  return detectedTypes.map(type => ({
    type,
    confidence: confidence * (0.85 + Math.random() * 0.15),
    coverage: Math.random() * 100,
    condition: getRandomElement(['excellent', 'good', 'fair', 'poor'])
  }));
}

function generateConditionAssessment(confidence: number) {
  return {
    overallCondition: getRandomElement(['excellent', 'good', 'fair', 'poor', 'critical']),
    confidence,
    specificIssues: getRandomElements([
      'wear_patterns', 'scratches', 'discoloration', 'moisture_damage',
      'loose_tiles', 'gaps_in_flooring', 'surface_irregularities'
    ], Math.floor(Math.random() * 4) + 1),
    affectedArea: Math.random() * 100
  };
}

function generateDamageDetection(confidence: number) {
  const damageTypes = ['water_damage', 'impact_damage', 'wear_damage', 'chemical_stains', 'structural_damage'];
  const detectedDamage = getRandomElements(damageTypes, Math.floor(Math.random() * 3));
  
  return detectedDamage.map(damage => ({
    type: damage,
    severity: getRandomElement(['minor', 'moderate', 'severe']),
    confidence: confidence * (0.8 + Math.random() * 0.2),
    location: `Område ${Math.floor(Math.random() * 10) + 1}`,
    estimatedRepairCost: Math.floor(Math.random() * 25000) + 5000
  }));
}

function generateMaterialIdentification(confidence: number) {
  const materials = ['vinyl', 'laminat', 'parket', 'keramiske_fliser', 'natursten', 'tæppe'];
  
  return {
    primaryMaterial: getRandomElement(materials),
    confidence,
    additionalMaterials: getRandomElements(materials, Math.floor(Math.random() * 2)),
    ageEstimate: `${Math.floor(Math.random() * 20) + 1} år`,
    brandIdentification: getRandomElement(['ikke_identificeret', 'Tarkett', 'Pergo', 'Kahrs', 'Ukendt'])
  };
}

function generateRecommendations() {
  const recommendations = [
    'Overvej totaludskiftning af gulv',
    'Lokal reparation anbefales',
    'Grundig rengøring og behandling',
    'Fugtspærre skal kontrolleres',
    'Professionel vurdering anbefales',
    'Materialet er i god stand',
    'Forebyggende vedligeholdelse nødvendig'
  ];
  
  return getRandomElements(recommendations, Math.floor(Math.random() * 3) + 1);
}

function generateAIMetadata(docType: string, confidence: number) {
  return {
    modelVersion: getRandomElement(['v2.1.0', 'v2.0.3', 'v1.9.8']),
    processingEngine: 'OLGulve-AI-Vision',
    algorithmConfidence: confidence,
    qualityScore: confidence * (0.9 + Math.random() * 0.1),
    processingDate: new Date().toISOString(),
    analysisType: docType,
    imageEnhancement: Math.random() > 0.5,
    autoCorrection: Math.random() > 0.7
  };
}

if (require.main === module) {
  seedDocumentsAndAI()
    .then(() => {
      console.log('✅ Document and AI seeding completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('❌ Seeding failed:', error);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}