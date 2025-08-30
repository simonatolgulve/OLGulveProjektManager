import { PrismaClient } from '@prisma/client';

type ProgressCallback = (current: number, total: number, item: string) => void;

// Sample floor plan document types
const documentTypes = [
  'floor_plan',
  'blueprint', 
  'architectural_drawing',
  'room_layout',
  'technical_drawing'
];

// Sample file extensions for documents
const documentExtensions = ['pdf', 'png', 'jpg', 'dwg'];

// Danish room names for AI detection
const danishRooms = [
  { name: 'Stue', type: 'LIVING_ROOM' },
  { name: 'Køkken', type: 'KITCHEN' },
  { name: 'Soveværelse', type: 'BEDROOM' },
  { name: 'Badeværelse', type: 'BATHROOM' },
  { name: 'Gang', type: 'HALLWAY' },
  { name: 'Kontor', type: 'OFFICE' },
  { name: 'Mødelokale', type: 'MEETING_ROOM' },
  { name: 'Reception', type: 'RECEPTION' },
  { name: 'Lager', type: 'STORAGE' },
  { name: 'Kantine', type: 'CAFETERIA' },
  { name: 'Toilet', type: 'TOILET' },
  { name: 'Garderobe', type: 'WARDROBE' },
  { name: 'Teknikrum', type: 'TECHNICAL_ROOM' },
  { name: 'Elevator', type: 'ELEVATOR' },
  { name: 'Trappeopgang', type: 'STAIRCASE' },
  { name: 'Produktionshal', type: 'PRODUCTION_HALL' },
  { name: 'Butik', type: 'SHOP' },
  { name: 'Restaurant', type: 'RESTAURANT' },
  { name: 'Klinik', type: 'CLINIC' },
  { name: 'Klasselokale', type: 'CLASSROOM' }
];

// AI model types used for processing
const aiModels = [
  'YOLOv8-Custom-Flooring',
  'SAM2-Room-Segmentation', 
  'Danish-OCR-v2',
  'Room-Detection-RCNN',
  'Floor-Classification-ResNet'
];

// Processing statuses - aligned with Prisma enum
const processingStatuses = [
  'PENDING',
  'PROCESSING', 
  'COMPLETED',
  'FAILED'
];

// Confidence level distributions (realistic AI confidence scores)
function generateConfidenceScore(): number {
  const random = Math.random();
  
  // Weighted distribution:
  // 60% high confidence (0.8-0.95)
  // 30% medium confidence (0.6-0.8) 
  // 10% low confidence (0.3-0.6)
  
  if (random < 0.6) {
    return parseFloat((0.8 + Math.random() * 0.15).toFixed(3));
  } else if (random < 0.9) {
    return parseFloat((0.6 + Math.random() * 0.2).toFixed(3));
  } else {
    return parseFloat((0.3 + Math.random() * 0.3).toFixed(3));
  }
}

// Generate room area based on room type
function generateRoomArea(roomType: string): number {
  const areaMappings: { [key: string]: { min: number, max: number } } = {
    'LIVING_ROOM': { min: 20, max: 80 },
    'KITCHEN': { min: 8, max: 25 },
    'BEDROOM': { min: 10, max: 30 },
    'BATHROOM': { min: 3, max: 12 },
    'HALLWAY': { min: 5, max: 20 },
    'OFFICE': { min: 12, max: 50 },
    'MEETING_ROOM': { min: 15, max: 100 },
    'RECEPTION': { min: 20, max: 60 },
    'STORAGE': { min: 5, max: 200 },
    'CAFETERIA': { min: 30, max: 150 },
    'TOILET': { min: 2, max: 6 },
    'WARDROBE': { min: 3, max: 15 },
    'TECHNICAL_ROOM': { min: 6, max: 25 },
    'ELEVATOR': { min: 4, max: 8 },
    'STAIRCASE': { min: 10, max: 30 },
    'PRODUCTION_HALL': { min: 100, max: 2000 },
    'SHOP': { min: 50, max: 500 },
    'RESTAURANT': { min: 80, max: 300 },
    'CLINIC': { min: 15, max: 40 },
    'CLASSROOM': { min: 25, max: 80 }
  };
  
  const mapping = areaMappings[roomType] || { min: 10, max: 50 };
  return parseFloat((Math.random() * (mapping.max - mapping.min) + mapping.min).toFixed(1));
}

// Generate bounding box coordinates for detected rooms
function generateBoundingBox() {
  const x = Math.floor(Math.random() * 800);
  const y = Math.floor(Math.random() * 600);
  const width = Math.floor(Math.random() * 200 + 50);
  const height = Math.floor(Math.random() * 200 + 50);
  
  return {
    x,
    y,
    width,
    height
  };
}

// Generate processing metadata
function generateProcessingMetadata(model: string) {
  return {
    model,
    version: '2.1.0',
    processingTime: Math.floor(Math.random() * 30000 + 5000), // 5-35 seconds
    imageResolution: `${Math.floor(Math.random() * 2000 + 1000)}x${Math.floor(Math.random() * 2000 + 1000)}`,
    fileSize: Math.floor(Math.random() * 10000000 + 1000000), // 1-10MB
    gpuUsed: Math.random() > 0.3,
    memoryUsed: `${Math.floor(Math.random() * 4000 + 1000)}MB`
  };
}

export async function seedDocumentsAndAI(
  prisma: PrismaClient,
  logProgress: ProgressCallback
) {
  console.log('🤖 Seeding documents and AI analysis results...');
  
  // Get existing projects and leads for document association
  const projects = await prisma.project.findMany();
  const leads = await prisma.lead.findMany();
  
  if (projects.length === 0 && leads.length === 0) {
    throw new Error('No projects or leads found. Please seed those first.');
  }
  
  const allEntities = [
    ...projects.map(p => ({ id: p.id, type: 'project', name: p.name })),
    ...leads.map(l => ({ id: l.id, type: 'lead', name: `${l.firstName} ${l.lastName}` }))
  ];
  
  const documents = [];
  const aiResults = [];
  const TOTAL_DOCUMENTS = 75;
  
  console.log(`   Creating ${TOTAL_DOCUMENTS} floor plan documents...`);
  
  // Generate documents
  for (let i = 1; i <= TOTAL_DOCUMENTS; i++) {
    const entity = allEntities[Math.floor(Math.random() * allEntities.length)];
    const docType = documentTypes[Math.floor(Math.random() * documentTypes.length)];
    const extension = documentExtensions[Math.floor(Math.random() * documentExtensions.length)];
    
    const document = {
      id: `doc-dk-${i.toString().padStart(3, '0')}`,
      filename: `${docType}_${entity.name.toLowerCase().replace(/ /g, '_')}_${Date.now()}.${extension}`,
      originalName: `Tegning_${i}_${entity.name.substring(0, 20)}.${extension}`,
      mimeType: extension === 'pdf' ? 'application/pdf' : `image/${extension}`,
      fileSize: Math.floor(Math.random() * 5000000 + 500000), // 0.5-5MB
      uploadPath: `/documents/${entity.type}s/${entity.id}/${docType}_${i}.${extension}`,
      uploaderId: 'system',
      projectId: entity.type === 'project' ? entity.id : null,
      status: processingStatuses[Math.floor(Math.random() * processingStatuses.length)] as any,
      createdAt: new Date(Date.now() - Math.floor(Math.random() * 60) * 24 * 60 * 60 * 1000), // Last 60 days
      updatedAt: new Date(),
    };
    
    documents.push(document);
    logProgress(i, TOTAL_DOCUMENTS, `Document: ${document.filename.substring(0, 30)}...`);
  }
  
  // Insert documents
  console.log('\n   Inserting documents into database...');
  for (let i = 0; i < documents.length; i++) {
    await prisma.document.upsert({
      where: { id: documents[i].id },
      update: documents[i],
      create: documents[i],
    });
    logProgress(i + 1, documents.length, `Saving document ${i + 1}`);
  }
  
  // Generate AI analysis results for documents
  console.log('\n   Creating AI analysis results...');
  
  const completedDocs = documents.filter(doc => 
    ['COMPLETED'].includes(doc.status)
  );
  
  for (let docIndex = 0; docIndex < completedDocs.length; docIndex++) {
    const document = completedDocs[docIndex];
    const model = aiModels[Math.floor(Math.random() * aiModels.length)];
    const roomCount = Math.floor(Math.random() * 8) + 2; // 2-9 rooms detected
    const overallConfidence = generateConfidenceScore();
    
    // Detected rooms for this document
    const detectedRooms = [];
    
    for (let roomIndex = 0; roomIndex < roomCount; roomIndex++) {
      const roomData = danishRooms[Math.floor(Math.random() * danishRooms.length)];
      const bbox = generateBoundingBox();
      const roomConfidence = generateConfidenceScore();
      const roomArea = generateRoomArea(roomData.type);
      
      detectedRooms.push({
        name: roomData.name,
        type: roomData.type,
        confidence: roomConfidence,
        area: roomArea,
        boundingBox: bbox,
        measurements: {
          width: Math.sqrt(roomArea * (Math.random() * 0.5 + 1.2)), // Assuming rectangular-ish rooms
          height: Math.sqrt(roomArea * (Math.random() * 0.5 + 0.8)),
          perimeter: Math.round(2 * (Math.sqrt(roomArea * 1.4) + Math.sqrt(roomArea * 0.7)))
        }
      });
    }
    
    const aiResult = {
      id: `ai-result-${document.id}`,
      projectId: document.projectId || projects[0]?.id, // Use document's project or fallback
      floorType: 'COMMERCIAL',
      totalSquareMeters: detectedRooms.reduce((sum, room) => sum + room.area, 0),
      averageRoomSize: detectedRooms.reduce((sum, room) => sum + room.area, 0) / roomCount,
      numberOfRooms: roomCount,
      roomDetails: {
        totalRoomsDetected: roomCount,
        totalArea: detectedRooms.reduce((sum, room) => sum + room.area, 0),
        averageConfidence: detectedRooms.reduce((sum, room) => sum + room.confidence, 0) / roomCount,
        rooms: detectedRooms,
        metadata: generateProcessingMetadata(model),
        processingNotes: overallConfidence < 0.7 ? 
          'Lav konfidencescore - anbefaler manuel gennemgang' : 
          'Automatisk detektering gennemført med høj konfidence'
      },
      confidence: overallConfidence,
      processedAt: new Date(document.createdAt.getTime() + Math.floor(Math.random() * 60) * 60 * 1000),
      createdAt: new Date(document.createdAt.getTime() + Math.floor(Math.random() * 60) * 60 * 1000), // Within 1 hour of doc upload
      updatedAt: new Date(),
    };
    
    aiResults.push(aiResult);
    logProgress(docIndex + 1, completedDocs.length, `AI result for doc ${docIndex + 1}`);
  }
  
  // Insert AI results
  console.log('\n   Inserting AI analysis results...');
  for (let i = 0; i < aiResults.length; i++) {
    if (aiResults[i].projectId) { // Only create if projectId exists
      await prisma.aIAnalysisResult.upsert({
        where: { id: aiResults[i].id },
        update: aiResults[i],
        create: aiResults[i],
      });
      logProgress(i + 1, aiResults.length, `Saving AI result ${i + 1}`);
    }
  }
  
  // Skip customer feedback and project messages for now as they require Customer entities
  console.log('\n   Skipping customer interactions (requires Customer entities)...');
  
  const customerFeedback = [];
  const projectMessages = [];
  
  // Skip for now
  const feedbackCount = 0;
  
  for (let i = 0; i < feedbackCount; i++) {
    const project = activeProjects[i];
    const feedbackTypes = ['QUESTION', 'COMPLAINT', 'COMPLIMENT', 'REQUEST'];
    const feedbackType = feedbackTypes[Math.floor(Math.random() * feedbackTypes.length)];
    
    const feedback = {
      id: `feedback-dk-${(i + 1).toString().padStart(3, '0')}`,
      customerId: `customer-${i + 1}`, // Creating a customer ID
      projectId: project.id,
      feedbackType: feedbackType,
      title: `Spørgsmål vedr. gulvprojekt`,
      content: `Hej, jeg har nogle spørgsmål angående vores gulvprojekt. Kan I kontakte mig?`,
      rating: Math.floor(Math.random() * 5) + 1, // 1-5 rating
      status: 'PENDING',
      createdAt: new Date(Date.now() - Math.floor(Math.random() * 14) * 24 * 60 * 60 * 1000), // Last 2 weeks
      updatedAt: new Date(),
    };
    
    customerFeedback.push(feedback);
    
    // Create corresponding project message
    const message = {
      id: `msg-dk-${(i + 1).toString().padStart(3, '0')}`,
      projectId: project.id,
      subject: `Re: ${feedback.title}`,
      content: `Tak for din henvendelse. Vi vender tilbage inden for 24 timer med svar på dine spørgsmål.`,
      messageType: 'GENERAL',
      priority: 'NORMAL',
      senderType: 'TEAM_MEMBER',
      senderUserId: project.userId,
      senderName: 'OLGulve Team',
      senderEmail: 'team@olgulve.dk',
      isRead: false,
      createdAt: new Date(feedback.createdAt.getTime() + 60 * 60 * 1000), // 1 hour after feedback
      updatedAt: new Date(),
    };
    
    projectMessages.push(message);
  }
  
  // Skip inserting feedback and messages for now
  if (customerFeedback.length > 0) {
    console.log('\n   Skipping customer feedback insertion...');
  }
  
  if (projectMessages.length > 0) {
    console.log('\n   Skipping project messages insertion...');
  }
  
  console.log('\n✅ Documents and AI results seeded successfully!');
  console.log(`   📊 Created:`);
  console.log(`      - ${documents.length} documents`);
  console.log(`      - ${aiResults.length} AI analysis results`);
  console.log(`      - ${customerFeedback.length} customer feedback entries`);
  console.log(`      - ${projectMessages.length} project messages`);
  console.log();
}