const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function createSampleLeads() {
  console.log('Creating sample leads...');
  
  try {
    // Clear existing sample leads first
    console.log('Clearing existing leads...');
    await prisma.lead.deleteMany({});
    console.log('✅ Cleared existing leads');
    // Create sample leads with Danish data
    const sampleLeads = await Promise.all([
      prisma.lead.create({
        data: {
          firstName: 'Københavns',
          lastName: 'Kommune',
          email: 'kontakt1@kk.dk',
          phone: '+45 33 66 33 66',
          company: 'Københavns Kommune',
          notes: 'Vi har brug for renovering af gulvet i rådhuset. Ca. 500 m² parket.',
          status: 'NEW',
          source: 'website',
          createdAt: new Date('2024-01-15'),
          updatedAt: new Date('2024-01-15')
        }
      }),
      
      prisma.lead.create({
        data: {
          firstName: 'Lars',
          lastName: 'Nielsen',
          email: 'lars@byggefirma-nielsen.dk',
          phone: '+45 25 55 44 33',
          company: 'Byggefirma Nielsen ApS',
          notes: 'Nyt kontorbyggeri på 1200 m². Skal have professionel gulvløsning.',
          status: 'QUALIFIED',
          source: 'referral',
          createdAt: new Date('2024-02-01'),
          updatedAt: new Date('2024-02-15')
        }
      }),
      
      prisma.lead.create({
        data: {
          firstName: 'Maria',
          lastName: 'Andersen',
          email: 'maria@homedesign.dk',
          phone: '+45 40 12 34 56',
          company: 'Home Design Studio',
          notes: 'Privat villarenovering i Hellerup. Ønsker luksus parketgulv i stue og soveværelser.',
          status: 'CONTACTED',
          source: 'social_media',
          createdAt: new Date('2024-02-10'),
          updatedAt: new Date('2024-02-20')
        }
      }),
      
      prisma.lead.create({
        data: {
          firstName: 'Dansk Supermarked',
          lastName: 'A/S',
          email: 'projekter@salling.dk',
          phone: '+45 89 88 88 88',
          company: 'Dansk Supermarked A/S',
          notes: 'Renovering af butiksgulve i 15 Netto-butikker. Skal være slidstærkt og nemt at vedligeholde.',
          status: 'PROPOSAL',
          source: 'email',
          createdAt: new Date('2024-02-25'),
          updatedAt: new Date('2024-03-01')
        }
      }),
      
      prisma.lead.create({
        data: {
          firstName: 'Thomas',
          lastName: 'Petersen',
          email: 'thomas@arkitektfirma.dk',
          phone: '+45 30 22 44 66',
          company: 'Arkitektfirma Petersen',
          notes: 'Nyt skoleprojekt i Århus. Brug for miljøvenlige gulvløsninger til 20 klasseværelser.',
          status: 'NEGOTIATION',
          source: 'website',
          createdAt: new Date('2024-03-05'),
          updatedAt: new Date('2024-03-10')
        }
      }),
      
      prisma.lead.create({
        data: {
          firstName: 'Jens',
          lastName: 'Hansen',
          email: 'jens@hansen-byg.dk',
          phone: '+45 22 33 44 55',
          company: 'Hansen Byg & Anlæg',
          notes: 'Gulvarbejde til nyt kontorhotel på 800 m². Moderne design med god akustik.',
          status: 'CLOSED_WON',
          source: 'google_ads',
          createdAt: new Date('2024-01-10'),
          updatedAt: new Date('2024-03-15')
        }
      })
    ]);

    console.log('✅ Created sample leads successfully!');
    console.log('Sample leads:');
    sampleLeads.forEach(lead => {
      console.log(`- ${lead.firstName} ${lead.lastName} (${lead.company}) - ${lead.status}`);
    });

  } catch (error) {
    console.error('❌ Error creating sample leads:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

createSampleLeads()
  .then(() => {
    console.log('🎉 Sample data creation completed!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('💥 Failed to create sample data:', error);
    process.exit(1);
  });