import { PrismaClient, LeadStatus, ProjectStatus } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

// Load fixture data
const addresses = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/danish-addresses.json'), 'utf8'));
const companies = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/danish-companies.json'), 'utf8'));
const names = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/danish-names.json'), 'utf8'));

// Utility functions
function getRandomElement<T>(array: T[]): T {
  return array[Math.floor(Math.random() * array.length)];
}

function getRandomElements<T>(array: T[], count: number): T[] {
  const shuffled = [...array].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, count);
}

function generateDanishPhone(): string {
  const prefixes = ['20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '30', '31', '40', '41', '42', '50', '51', '52', '53', '60', '61', '71', '81', '91', '92', '93'];
  const prefix = getRandomElement(prefixes);
  const suffix = Math.floor(Math.random() * 900000) + 100000;
  return `+45 ${prefix} ${suffix.toString().slice(0, 2)} ${suffix.toString().slice(2, 4)} ${suffix.toString().slice(4)}`;
}

function generateEmail(firstName: string, lastName: string, company?: string): string {
  const domains = ['gmail.com', 'hotmail.com', 'yahoo.dk', 'outlook.dk'];
  if (company) {
    // Generate company domain from company name
    const companyDomain = company.toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .replace(/a\/s|aps|as$/i, '') + '.dk';
    return `${firstName.toLowerCase()}.${lastName.toLowerCase()}@${companyDomain}`;
  }
  return `${firstName.toLowerCase()}.${lastName.toLowerCase()}@${getRandomElement(domains)}`;
}

function getRandomDate(startDate: Date, endDate: Date): Date {
  return new Date(startDate.getTime() + Math.random() * (endDate.getTime() - startDate.getTime()));
}

function getProjectValue(projectType: string, area: number): number {
  const baseRates = {
    'office_renovation': 850,
    'warehouse_flooring': 320,
    'retail_space': 650,
    'healthcare_facility': 950,
    'educational': 580,
    'residential_complex': 720,
    'restaurant': 780,
    'industrial': 420,
    'showroom': 1200,
    'laboratory': 1500
  };
  
  const rate = baseRates[projectType as keyof typeof baseRates] || 600;
  return Math.round(area * rate * (0.8 + Math.random() * 0.4)); // ±20% variation
}

export async function seedLeadsAndProjects() {
  console.log('🌱 Seeding leads and projects...');

  // Ensure we have users to assign to
  const users = await prisma.user.findMany();
  if (users.length === 0) {
    console.warn('⚠️  No users found. Please run basic seed first.');
    return;
  }

  // Generate 120 realistic Danish leads
  const leadStatuses: LeadStatus[] = ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'CLOSED_WON', 'CLOSED_LOST'];
  const leadSources = ['WEBSITE', 'REFERRAL', 'DIRECT', 'SOCIAL_MEDIA', 'EMAIL_CAMPAIGN', 'TRADE_SHOW', 'COLD_CALL'];
  const utmSources = ['google', 'facebook', 'linkedin', 'email', 'referral', 'direct'];
  const utmMediums = ['cpc', 'social', 'email', 'referral', 'organic'];
  const landingPages = ['/services/parket', '/services/vinyl', '/services/commercial', '/contact', '/quote-request'];

  const leads = [];
  
  for (let i = 0; i < 120; i++) {
    const firstName = getRandomElement(names.firstNames);
    const lastName = getRandomElement(names.lastNames);
    const company = Math.random() > 0.3 ? getRandomElement(companies) : null;
    const address = getRandomElement(addresses);
    const assignedUser = getRandomElement(users);
    const createdUser = getRandomElement(users);
    
    // Weighted distribution for lead status (more NEW and CONTACTED)
    const statusWeights = [0.25, 0.25, 0.2, 0.15, 0.08, 0.04, 0.03]; // Corresponding to leadStatuses array
    let random = Math.random();
    let statusIndex = 0;
    for (let j = 0; j < statusWeights.length; j++) {
      random -= statusWeights[j];
      if (random <= 0) {
        statusIndex = j;
        break;
      }
    }
    const status = leadStatuses[statusIndex];

    const createdAt = getRandomDate(new Date('2024-01-01'), new Date());
    const updatedAt = new Date(createdAt.getTime() + Math.random() * (Date.now() - createdAt.getTime()));

    const lead = {
      firstName,
      lastName,
      email: generateEmail(firstName, lastName, company?.name),
      phone: generateDanishPhone(),
      company: company?.name || null,
      status,
      notes: generateLeadNotes(status, company?.type),
      source: getRandomElement(leadSources),
      assignedToId: Math.random() > 0.1 ? assignedUser.id : null, // 90% assigned
      createdById: createdUser.id,
      createdAt,
      updatedAt,
      ipAddress: generateDanishIP(),
      landingPage: getRandomElement(landingPages),
      referralUrl: Math.random() > 0.7 ? generateReferralUrl() : null,
      userAgent: generateUserAgent(),
      utmCampaign: Math.random() > 0.5 ? generateCampaignName() : null,
      utmContent: Math.random() > 0.6 ? generateUtmContent() : null,
      utmMedium: Math.random() > 0.4 ? getRandomElement(utmMediums) : null,
      utmSource: Math.random() > 0.4 ? getRandomElement(utmSources) : null,
      utmTerm: Math.random() > 0.7 ? generateUtmTerm() : null,
      consentGiven: Math.random() > 0.1, // 90% consent given
      consentDate: Math.random() > 0.1 ? createdAt : null,
      marketingOptOut: Math.random() > 0.85, // 15% opt out
    };

    leads.push(lead);
  }

  // Insert leads in batches
  const batchSize = 20;
  const createdLeads = [];
  
  for (let i = 0; i < leads.length; i += batchSize) {
    const batch = leads.slice(i, i + batchSize);
    for (const leadData of batch) {
      try {
        const createdLead = await prisma.lead.upsert({
          where: { email: leadData.email },
          update: leadData,
          create: leadData,
        });
        createdLeads.push(createdLead);
      } catch (error) {
        console.warn(`⚠️  Failed to create lead ${leadData.email}:`, error.message);
      }
    }
    console.log(`✓ Created leads batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(leads.length / batchSize)}`);
  }

  console.log(`✓ Created ${createdLeads.length} leads`);

  // Generate 50+ Projects with realistic Danish data
  const projectTypes = [
    'office_renovation', 'warehouse_flooring', 'retail_space', 'healthcare_facility',
    'educational', 'residential_complex', 'restaurant', 'industrial', 'showroom', 'laboratory'
  ];
  const projectStatuses: ProjectStatus[] = ['PLANNING', 'IN_PROGRESS', 'REVIEW', 'COMPLETED', 'CANCELLED'];

  const projects = [];
  
  for (let i = 0; i < 55; i++) {
    const projectType = getRandomElement(projectTypes);
    const company = getRandomElement(companies);
    const address = getRandomElement(addresses);
    const assignedUser = getRandomElement(users);
    
    // Generate realistic project area based on type
    const area = generateProjectArea(projectType);
    const totalValue = getProjectValue(projectType, area);
    
    // Weighted status distribution (more active projects)
    const statusWeights = [0.3, 0.35, 0.15, 0.15, 0.05];
    let random = Math.random();
    let statusIndex = 0;
    for (let j = 0; j < statusWeights.length; j++) {
      random -= statusWeights[j];
      if (random <= 0) {
        statusIndex = j;
        break;
      }
    }
    const status = projectStatuses[statusIndex];

    const createdAt = getRandomDate(new Date('2023-06-01'), new Date());
    const startDate = status !== 'PLANNING' ? getRandomDate(createdAt, new Date()) : null;
    const endDate = ['COMPLETED', 'CANCELLED'].includes(status) ? 
      getRandomDate(startDate || createdAt, new Date()) : null;
    const completedAt = status === 'COMPLETED' ? endDate : null;

    const project = {
      name: generateProjectName(projectType, company.name),
      description: generateProjectDescription(projectType, area),
      status,
      address: address.address,
      city: address.city,
      postalCode: address.postalCode,
      projectType,
      startDate,
      endDate,
      completedAt,
      totalValue,
      userId: assignedUser.id,
      createdAt,
      updatedAt: getRandomDate(createdAt, new Date()),
    };

    projects.push(project);
  }

  // Insert projects
  const createdProjects = [];
  for (const projectData of projects) {
    try {
      const createdProject = await prisma.project.create({
        data: projectData,
      });
      createdProjects.push(createdProject);
    } catch (error) {
      console.warn(`⚠️  Failed to create project ${projectData.name}:`, error.message);
    }
  }

  console.log(`✓ Created ${createdProjects.length} projects`);

  // Create Lead Status History for some leads
  const statusHistories = [];
  for (const lead of getRandomElements(createdLeads, 30)) {
    if (lead.status !== 'NEW') {
      // Add previous status
      const previousStatuses = leadStatuses.slice(0, leadStatuses.indexOf(lead.status));
      if (previousStatuses.length > 0) {
        statusHistories.push({
          leadId: lead.id,
          fromStatus: getRandomElement(previousStatuses),
          toStatus: lead.status,
          changedAt: getRandomDate(lead.createdAt, lead.updatedAt),
          changedById: lead.assignedToId || lead.createdById,
          reason: generateStatusChangeReason(lead.status),
        });
      }
    }
  }

  for (const historyData of statusHistories) {
    try {
      await prisma.leadStatusHistory.create({ data: historyData });
    } catch (error) {
      console.warn(`⚠️  Failed to create lead status history:`, error.message);
    }
  }

  console.log(`✓ Created ${statusHistories.length} lead status history records`);

  return { leads: createdLeads, projects: createdProjects };
}

// Helper functions for generating realistic data
function generateLeadNotes(status: LeadStatus, companyType?: string): string {
  const templates = {
    NEW: [
      'Ny henvendelse via hjemmeside',
      'Interesseret i gulvløsninger til nyt projekt',
      'Har behov for pristilbud på gulvrenovering'
    ],
    CONTACTED: [
      'Første kontakt etableret. Afventer mødetid.',
      'Telefonsamtale gennemført. Sender tilbud.',
      'Email sendt med produktinformation'
    ],
    QUALIFIED: [
      'Kvalificeret kunde med reelt projekt',
      'Budget bekræftet. Planlægger besigtigelse.',
      'Beslutningstagere identificeret'
    ],
    PROPOSAL: [
      'Tilbud sendt. Afventer feedback.',
      'Præsentation planlagt næste uge',
      'Forhandling om pris og leveringstid'
    ],
    NEGOTIATION: [
      'Prisforhandling i gang',
      'Afklarning af tekniske specifikationer',
      'Kontrakt under udarbejdelse'
    ],
    CLOSED_WON: [
      'Kontrakt underskrevet! Projekt starter snart.',
      'Aftale indgået. Planlægger opstart.',
      'Succesfuld afslutning af salgsproces'
    ],
    CLOSED_LOST: [
      'Valgte konkurrent pga. lavere pris',
      'Projekt udskudt på ubestemt tid',
      'Budget ikke tilstede for øjeblikket'
    ]
  };

  return getRandomElement(templates[status]);
}

function generateDanishIP(): string {
  // Danish IP ranges (simplified)
  const ranges = ['85.191', '87.48', '109.105', '185.129', '194.177'];
  const range = getRandomElement(ranges);
  return `${range}.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
}

function generateReferralUrl(): string {
  const referrers = [
    'https://google.com/search?q=gulvfirma+københavn',
    'https://facebook.com/groups/bygge-renovering',
    'https://linkedin.com/company/byggefirma',
    'https://dba.dk/ejendomme',
    'https://yellow.dk/s/gulvfirma'
  ];
  return getRandomElement(referrers);
}

function generateUserAgent(): string {
  const agents = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/91.0.4472.124',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/14.1.1',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 14_6 like Mac OS X) AppleWebKit/605.1.15',
    'Mozilla/5.0 (Android 11; Mobile; rv:89.0) Gecko/89.0 Firefox/89.0'
  ];
  return getRandomElement(agents);
}

function generateCampaignName(): string {
  const campaigns = [
    'spring_renovation_2024',
    'commercial_flooring_dk',
    'premium_parquet_offer',
    'vinyl_solutions_campaign',
    'industrial_flooring_promo'
  ];
  return getRandomElement(campaigns);
}

function generateUtmContent(): string {
  const content = [
    'hero_banner', 'sidebar_ad', 'footer_link', 'product_showcase', 
    'newsletter_cta', 'social_post', 'blog_article'
  ];
  return getRandomElement(content);
}

function generateUtmTerm(): string {
  const terms = [
    'gulvfirma', 'parketgulv', 'vinyl gulv', 'epoxy gulv', 'laminat',
    'gulvrenovering', 'erhvervsgulv', 'industrigulv'
  ];
  return getRandomElement(terms);
}

function generateProjectArea(projectType: string): number {
  const areaRanges = {
    'office_renovation': [200, 1500],
    'warehouse_flooring': [800, 5000],
    'retail_space': [150, 800],
    'healthcare_facility': [300, 2000],
    'educational': [500, 3000],
    'residential_complex': [1000, 8000],
    'restaurant': [80, 300],
    'industrial': [1500, 10000],
    'showroom': [200, 1000],
    'laboratory': [100, 600]
  };

  const [min, max] = areaRanges[projectType as keyof typeof areaRanges] || [100, 1000];
  return Math.floor(min + Math.random() * (max - min));
}

function generateProjectName(projectType: string, companyName: string): string {
  const templates = {
    'office_renovation': `${companyName} - Kontor Gulvrenovering`,
    'warehouse_flooring': `${companyName} - Lager Gulvinstallation`,
    'retail_space': `${companyName} - Butiksgulv Projekt`,
    'healthcare_facility': `${companyName} - Hospitalgulv`,
    'educational': `${companyName} - Skolegulv Installation`,
    'residential_complex': `${companyName} - Boligkompleks Gulve`,
    'restaurant': `${companyName} - Restaurant Gulvrenovering`,
    'industrial': `${companyName} - Industrigulv Projekt`,
    'showroom': `${companyName} - Showroom Gulv`,
    'laboratory': `${companyName} - Laboratoriegulv`
  };

  return templates[projectType as keyof typeof templates] || `${companyName} - Gulvprojekt`;
}

function generateProjectDescription(projectType: string, area: number): string {
  const descriptions = {
    'office_renovation': `Komplet gulvrenovering af kontorfaciliteter på ${area}m². Inkluderer fjernelse af eksisterende gulv og installation af nyt gulv.`,
    'warehouse_flooring': `Installation af slidstærkt lagergulv på ${area}m². Fokus på holdbarhed og let vedligeholdelse.`,
    'retail_space': `Butiksgulv installation på ${area}m² med fokus på æstetik og kundetrafik.`,
    'healthcare_facility': `Hygiejnisk gulvløsning til sundhedsområdet på ${area}m². Antibakterielle og let rengørbare materialer.`,
    'educational': `Uddannelsesinstitution gulvprojekt på ${area}m². Fokus på sikkerhed og støjdæmpning.`,
    'residential_complex': `Boligkompleks gulvinstallation på ${area}m². Forskellige gulvtyper til forskellige rum.`,
    'restaurant': `Restaurant gulvprojekt på ${area}m². Mad-sikre og hygiejniske gulvmaterialer.`,
    'industrial': `Industrigulv installation på ${area}m². Kemikalieresistente og slidstærke materialer.`,
    'showroom': `Luksuriøst showroom gulv på ${area}m². Fokus på premium udseende og indtryk.`,
    'laboratory': `Specialiseret laboratoriegulv på ${area}m². Kemikalieresistent og antistatisk.`
  };

  return descriptions[projectType as keyof typeof descriptions] || `Gulvprojekt på ${area}m².`;
}

function generateStatusChangeReason(status: LeadStatus): string {
  const reasons = {
    CONTACTED: 'Telefonisk henvendelse gennemført',
    QUALIFIED: 'Budget og beslutningstagere bekræftet',
    PROPOSAL: 'Tilbud udarbejdet og sendt',
    NEGOTIATION: 'Prisforhandling påbegyndt',
    CLOSED_WON: 'Kontrakt indgået',
    CLOSED_LOST: 'Projekt ikke realiseret'
  };

  return reasons[status] || 'Status opdateret';
}

if (require.main === module) {
  seedLeadsAndProjects()
    .then(() => {
      console.log('✅ Lead and project seeding completed successfully');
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