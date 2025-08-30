/**
 * Test suite for Danish translations in UI components
 * Part 1: Foundation for Danish language support
 */

/**
 * @jest-environment jsdom
 */
import { describe, it, expect } from '@jest/globals';

// Reset the module mock for this test
jest.doMock('@/lib/i18n', () => jest.requireActual('@/lib/i18n'));

const { getDanishTranslation, getTranslation } = jest.requireActual('@/lib/i18n');
type Language = 'da' | 'en';

describe('Danish Translation System', () => {
  describe('getDanishTranslation', () => {
    it('should return Danish translation for common UI elements', () => {
      // Navigation and buttons
      expect(getDanishTranslation('sign_in')).toBe('Log ind');
      expect(getDanishTranslation('sign_out')).toBe('Log ud');
      expect(getDanishTranslation('dashboard')).toBe('Kontrolpanel');
      expect(getDanishTranslation('go_to_dashboard')).toBe('Gå til kontrolpanel');
      
      // Welcome messages
      expect(getDanishTranslation('welcome_back')).toBe('Velkommen tilbage');
      expect(getDanishTranslation('welcome_to_ol_gulve')).toBe('Velkommen til OL Gulve Projekt Manager');
      
      // Sales leads page
      expect(getDanishTranslation('sales_leads')).toBe('Salgsmuligheder');
      expect(getDanishTranslation('manage_sales_leads')).toBe('Administrer dine salgsmuligheder og pipeline');
      expect(getDanishTranslation('add_new_lead')).toBe('Tilføj ny salgsmulighed');
      expect(getDanishTranslation('no_leads_found')).toBe('Ingen salgsmuligheder fundet');
      expect(getDanishTranslation('start_by_adding_lead')).toBe('Start med at tilføje din første salgsmulighed for at begynde at administrere din salgspipeline.');
      
      // Table headers
      expect(getDanishTranslation('name')).toBe('Navn');
      expect(getDanishTranslation('email')).toBe('E-mail');
      expect(getDanishTranslation('phone')).toBe('Telefon');
      expect(getDanishTranslation('company')).toBe('Firma');
      expect(getDanishTranslation('status')).toBe('Status');
      expect(getDanishTranslation('created')).toBe('Oprettet');
      expect(getDanishTranslation('actions')).toBe('Handlinger');
      
      // Status badges
      expect(getDanishTranslation('status_new')).toBe('Ny');
      expect(getDanishTranslation('status_contacted')).toBe('Kontaktet');
      expect(getDanishTranslation('status_qualified')).toBe('Kvalificeret');
      expect(getDanishTranslation('status_proposal')).toBe('Tilbud');
      expect(getDanishTranslation('status_negotiation')).toBe('Forhandling');
      expect(getDanishTranslation('status_closed_won')).toBe('Vundet');
      expect(getDanishTranslation('status_closed_lost')).toBe('Tabt');
      
      // Action buttons
      expect(getDanishTranslation('view')).toBe('Vis');
      expect(getDanishTranslation('edit')).toBe('Rediger');
      
      // Loading states
      expect(getDanishTranslation('loading')).toBe('Indlæser');
      expect(getDanishTranslation('loading_leads')).toBe('Indlæser salgsmuligheder...');
      
      // Error states
      expect(getDanishTranslation('error_loading_leads')).toBe('Fejl ved indlæsning af salgsmuligheder');
      
      // User info
      expect(getDanishTranslation('user_information')).toBe('Brugerinformation');
      expect(getDanishTranslation('role')).toBe('Rolle');
      
      // Workspace
      expect(getDanishTranslation('project_workspace')).toBe('Projekt arbejdsområde');
      
      // Home page
      expect(getDanishTranslation('floor_plan_project_management')).toBe('Gulvplan projektstyringssystem');
    });
    
    it('should return key if translation not found', () => {
      expect(getDanishTranslation('unknown_key')).toBe('unknown_key');
    });
  });
  
  describe('getTranslation', () => {
    it('should return Danish translation when language is Danish', () => {
      expect(getTranslation('sign_in', 'da')).toBe('Log ind');
      expect(getTranslation('dashboard', 'da')).toBe('Kontrolpanel');
      expect(getTranslation('sales_leads', 'da')).toBe('Salgsmuligheder');
    });
    
    it('should return English translation when language is English', () => {
      expect(getTranslation('sign_in', 'en')).toBe('Sign In');
      expect(getTranslation('dashboard', 'en')).toBe('Dashboard');
      expect(getTranslation('sales_leads', 'en')).toBe('Sales Leads');
    });
    
    it('should default to English if language not specified', () => {
      expect(getTranslation('sign_in')).toBe('Sign In');
      expect(getTranslation('dashboard')).toBe('Dashboard');
    });
    
    it('should return key if translation not found in any language', () => {
      expect(getTranslation('unknown_key', 'da')).toBe('unknown_key');
      expect(getTranslation('unknown_key', 'en')).toBe('unknown_key');
    });
  });
  
  describe('Language type', () => {
    it('should support Danish and English languages', () => {
      const danishLang: Language = 'da';
      const englishLang: Language = 'en';
      
      expect(danishLang).toBe('da');
      expect(englishLang).toBe('en');
    });
  });
});