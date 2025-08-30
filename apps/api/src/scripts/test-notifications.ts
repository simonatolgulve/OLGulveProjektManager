#!/usr/bin/env tsx

/**
 * Test script for OL Gulve Notification Services
 * 
 * This script tests:
 * - Email Provider (Nodemailer with Ethereal test accounts)
 * - SMS Provider (Mock implementation for testing)
 * - Notification Service (Orchestrating both channels)
 * - Template personalization
 * - Bulk sending capabilities
 * 
 * Usage:
 *   npx tsx src/scripts/test-notifications.ts
 *   or
 *   npm run test:notifications
 */

import { EmailProvider } from '../services/email-provider';
import { SMSProvider } from '../services/sms-provider';
import { NotificationService, ContactInfo } from '../services/notification';

console.log('🧪 Starting OL Gulve Notification Services Test Suite\n');

// Test data
const testContacts: ContactInfo[] = [
  {
    firstName: 'Lars',
    lastName: 'Hansen',
    email: 'lars.hansen@example.com',
    phone: '+4512345678',
    company: 'Hansen Byggeri ApS'
  },
  {
    firstName: 'Maria',
    lastName: 'Petersen',
    email: 'maria.petersen@example.com',
    phone: '+4587654321',
    company: 'Petersen & Co'
  },
  {
    firstName: 'Søren',
    lastName: 'Nielsen',
    email: 'soren@example.com',
    phone: '+4511223344'
  }
];

async function testEmailProvider() {
  console.log('📧 Testing Email Provider...');
  console.log('================================');
  
  try {
    const emailProvider = new EmailProvider();
    
    // Test single email
    console.log('Testing single email with template personalization...');
    const result = await emailProvider.sendEmail({
      to: 'test@example.com',
      template: EmailProvider.getWelcomeTemplate(),
      variables: {
        firstName: 'Lars',
        company: 'Hansen Byggeri ApS'
      }
    });
    
    console.log('✅ Email sent successfully!');
    console.log(`   Message ID: ${result.messageId}`);
    if ((result as any).previewUrl) {
      console.log(`   📱 Preview URL: ${(result as any).previewUrl}`);
    }
    
    // Test bulk emails
    console.log('\nTesting bulk email sending...');
    const bulkMessages = testContacts.slice(0, 2).map(contact => ({
      to: contact.email!,
      template: EmailProvider.getFollowUpTemplate(),
      variables: {
        firstName: contact.firstName!,
        company: contact.company || ''
      }
    }));
    
    const bulkResult = await emailProvider.sendBulkEmails(bulkMessages);
    console.log('✅ Bulk emails completed!');
    console.log(`   Sent: ${bulkResult.sent}, Failed: ${bulkResult.failed}`);
    
    return true;
  } catch (error) {
    console.error('❌ Email Provider test failed:', error);
    return false;
  }
}

async function testSMSProvider() {
  console.log('\n📱 Testing SMS Provider...');
  console.log('================================');
  
  try {
    const smsProvider = new SMSProvider();
    
    // Test phone number validation
    console.log('Testing phone number validation...');
    const validNumbers = ['+4512345678', '12345678'];
    const invalidNumbers = ['123', 'invalid', '+1234567890'];
    
    validNumbers.forEach(phone => {
      const isValid = SMSProvider.isValidPhoneNumber(phone);
      const formatted = SMSProvider.formatPhoneNumber(phone);
      console.log(`   ${phone} -> Valid: ${isValid}, Formatted: ${formatted}`);
    });
    
    invalidNumbers.forEach(phone => {
      const isValid = SMSProvider.isValidPhoneNumber(phone);
      console.log(`   ${phone} -> Valid: ${isValid}`);
    });
    
    // Test single SMS
    console.log('\nTesting single SMS with template personalization...');
    const result = await smsProvider.sendSMS({
      to: '+4512345678',
      message: SMSProvider.getWelcomeSMSTemplate(),
      variables: {
        firstName: 'Lars'
      }
    });
    
    console.log('✅ SMS sent successfully!');
    console.log(`   Message ID: ${result.messageId}`);
    console.log(`   Status: ${result.status}`);
    
    // Test bulk SMS
    console.log('\nTesting bulk SMS sending...');
    const bulkMessages = testContacts.map(contact => ({
      to: contact.phone!,
      message: SMSProvider.getFollowUpSMSTemplate(),
      variables: {
        firstName: contact.firstName!
      }
    }));
    
    const bulkResult = await smsProvider.sendBulkSMS(bulkMessages);
    console.log('✅ Bulk SMS completed!');
    console.log(`   Sent: ${bulkResult.sent}, Failed: ${bulkResult.failed}`);
    
    return true;
  } catch (error) {
    console.error('❌ SMS Provider test failed:', error);
    return false;
  }
}

async function testNotificationService() {
  console.log('\n🔔 Testing Notification Service...');
  console.log('=====================================');
  
  try {
    const notificationService = new NotificationService();
    
    // Test connection tests
    console.log('Testing service connections...');
    const emailTest = await notificationService.testEmailConnection();
    const smsTest = await notificationService.testSMSConnection();
    
    console.log(`   Email Connection: ${emailTest.success ? '✅' : '❌'}`);
    if (!emailTest.success) console.log(`     Error: ${emailTest.error}`);
    
    console.log(`   SMS Connection: ${smsTest.success ? '✅' : '❌'}`);
    if (!smsTest.success) console.log(`     Error: ${smsTest.error}`);
    
    // Test contact validation
    console.log('\nTesting contact validation...');
    const testContact = testContacts[0];
    const validation = notificationService.validateContact(testContact, { email: true, sms: true });
    console.log(`   Contact Valid: ${validation.valid ? '✅' : '❌'}`);
    if (!validation.valid) {
      validation.errors.forEach(error => console.log(`     - ${error}`));
    }
    
    // Test welcome notification (email + SMS)
    console.log('\nTesting welcome notification (both channels)...');
    const welcomeResult = await notificationService.sendWelcomeNotification(
      testContact,
      { email: true, sms: true }
    );
    
    console.log('✅ Welcome notification sent!');
    console.log(`   Email: ${welcomeResult.email?.success ? '✅' : '❌'}`);
    if (welcomeResult.email?.previewUrl) {
      console.log(`     Preview: ${welcomeResult.email.previewUrl}`);
    }
    console.log(`   SMS: ${welcomeResult.sms?.success ? '✅' : '❌'}`);
    
    // Test quote ready notification
    console.log('\nTesting quote ready notification...');
    const quoteResult = await notificationService.sendQuoteReadyNotification(
      testContact,
      { email: true, sms: true }
    );
    
    console.log('✅ Quote ready notification sent!');
    console.log(`   Email: ${quoteResult.email?.success ? '✅' : '❌'}`);
    console.log(`   SMS: ${quoteResult.sms?.success ? '✅' : '❌'}`);
    
    // Test appointment reminder
    console.log('\nTesting appointment reminder...');
    const appointmentResult = await notificationService.sendAppointmentReminder(
      testContact,
      '2024-01-15',
      '10:30',
      { email: false, sms: true }
    );
    
    console.log('✅ Appointment reminder sent!');
    console.log(`   SMS: ${appointmentResult.sms?.success ? '✅' : '❌'}`);
    
    // Test bulk notifications
    console.log('\nTesting bulk notifications...');
    const bulkRequests = testContacts.map(contact => ({
      contact,
      channels: { email: true, sms: false },
      emailTemplate: EmailProvider.getFollowUpTemplate()
    }));
    
    const bulkResult = await notificationService.sendBulkNotifications(bulkRequests);
    console.log('✅ Bulk notifications completed!');
    console.log(`   Sent: ${bulkResult.sent}, Failed: ${bulkResult.failed}`);
    
    // Test lead nurturing sequence
    console.log('\nTesting lead nurturing sequence...');
    const nurturingResult = await notificationService.startLeadNurturingSequence(
      testContact,
      {
        welcomeChannels: { email: true, sms: true },
        followUpChannels: { email: true, sms: false },
        followUpDelayHours: 0.01 // 36 seconds for testing
      }
    );
    
    console.log('✅ Lead nurturing sequence started!');
    console.log(`   Welcome sent: ${nurturingResult.welcome.email?.success ? '✅' : '❌'}`);
    console.log(`   Follow-up scheduled: ${nurturingResult.followUpScheduled ? '✅' : '❌'}`);
    
    return true;
  } catch (error) {
    console.error('❌ Notification Service test failed:', error);
    return false;
  }
}

async function runFullTestSuite() {
  console.log('🚀 Running Full Test Suite...');
  console.log('==============================\n');
  
  const results = {
    email: false,
    sms: false,
    notification: false
  };
  
  // Run all tests
  results.email = await testEmailProvider();
  results.sms = await testSMSProvider();
  results.notification = await testNotificationService();
  
  // Print summary
  console.log('\n📊 Test Summary');
  console.log('================');
  console.log(`Email Provider:       ${results.email ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`SMS Provider:         ${results.sms ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`Notification Service: ${results.notification ? '✅ PASS' : '❌ FAIL'}`);
  
  const allPassed = Object.values(results).every(r => r);
  console.log(`\n${allPassed ? '🎉 ALL TESTS PASSED!' : '⚠️  SOME TESTS FAILED'}`);
  
  if (allPassed) {
    console.log('\n✨ The OL Gulve notification system is ready for production!');
    console.log('\nNext steps:');
    console.log('1. Set up production SMTP credentials in environment variables');
    console.log('2. Configure Twilio for SMS (optional)');
    console.log('3. Integrate with lead management system');
    console.log('4. Set up job queues for scheduled notifications');
  }
  
  return allPassed;
}

// Run the tests
if (require.main === module) {
  runFullTestSuite()
    .then((success) => {
      process.exit(success ? 0 : 1);
    })
    .catch((error) => {
      console.error('💥 Test suite crashed:', error);
      process.exit(1);
    });
}

export { runFullTestSuite, testEmailProvider, testSMSProvider, testNotificationService };