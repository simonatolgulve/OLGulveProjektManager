/**
 * Internationalization support for Danish UI
 * Part 1: Foundation implementation
 * 
 * Code and API remain in English as per requirement
 * UI text is translated to Danish
 */

export type Language = 'da' | 'en';

interface Translations {
  [key: string]: {
    da: string;
    en: string;
  };
}

// Translation mappings for UI elements
const translations: Translations = {
  // Navigation and authentication
  sign_in: {
    da: 'Log ind',
    en: 'Sign In'
  },
  sign_out: {
    da: 'Log ud',
    en: 'Sign Out'
  },
  dashboard: {
    da: 'Kontrolpanel',
    en: 'Dashboard'
  },
  go_to_dashboard: {
    da: 'Gå til kontrolpanel',
    en: 'Go to Dashboard'
  },
  
  // Welcome messages
  welcome_back: {
    da: 'Velkommen tilbage',
    en: 'Welcome back'
  },
  welcome_to_ol_gulve: {
    da: 'Velkommen til OL Gulve Projekt Manager',
    en: 'Welcome to OL Gulve Project Manager'
  },
  
  // Sales leads page
  sales_leads: {
    da: 'Salgsmuligheder',
    en: 'Sales Leads'
  },
  manage_sales_leads: {
    da: 'Administrer dine salgsmuligheder og pipeline',
    en: 'Manage your sales leads and pipeline'
  },
  add_new_lead: {
    da: 'Tilføj ny salgsmulighed',
    en: 'Add New Lead'
  },
  no_leads_found: {
    da: 'Ingen salgsmuligheder fundet',
    en: 'No leads found'
  },
  start_by_adding_lead: {
    da: 'Start med at tilføje din første salgsmulighed for at begynde at administrere din salgspipeline.',
    en: 'Start by adding your first lead to begin managing your sales pipeline.'
  },
  
  // Table headers
  name: {
    da: 'Navn',
    en: 'Name'
  },
  email: {
    da: 'E-mail',
    en: 'Email'
  },
  phone: {
    da: 'Telefon',
    en: 'Phone'
  },
  company: {
    da: 'Firma',
    en: 'Company'
  },
  status: {
    da: 'Status',
    en: 'Status'
  },
  created: {
    da: 'Oprettet',
    en: 'Created'
  },
  actions: {
    da: 'Handlinger',
    en: 'Actions'
  },
  
  // Status badges
  status_new: {
    da: 'Ny',
    en: 'New'
  },
  status_contacted: {
    da: 'Kontaktet',
    en: 'Contacted'
  },
  status_qualified: {
    da: 'Kvalificeret',
    en: 'Qualified'
  },
  status_proposal: {
    da: 'Tilbud',
    en: 'Proposal'
  },
  status_negotiation: {
    da: 'Forhandling',
    en: 'Negotiation'
  },
  status_closed_won: {
    da: 'Vundet',
    en: 'Closed Won'
  },
  status_closed_lost: {
    da: 'Tabt',
    en: 'Closed Lost'
  },
  
  // Action buttons
  view: {
    da: 'Vis',
    en: 'View'
  },
  edit: {
    da: 'Rediger',
    en: 'Edit'
  },
  
  // Loading states
  loading: {
    da: 'Indlæser',
    en: 'Loading'
  },
  loading_leads: {
    da: 'Indlæser salgsmuligheder...',
    en: 'Loading leads...'
  },
  
  // Error states
  error_loading_leads: {
    da: 'Fejl ved indlæsning af salgsmuligheder',
    en: 'Error loading leads'
  },
  
  // User info
  user_information: {
    da: 'Brugerinformation',
    en: 'User Information'
  },
  role: {
    da: 'Rolle',
    en: 'Role'
  },
  
  // Workspace
  project_workspace: {
    da: 'Projekt arbejdsområde',
    en: 'Project Workspace'
  },
  
  // Home page
  floor_plan_project_management: {
    da: 'Gulvplan projektstyringssystem',
    en: 'Floor plan project management system'
  },
  
  // Dashboard specific
  welcome_back_greeting: {
    da: 'Velkommen tilbage! 👋',
    en: 'Welcome back! 👋'
  },
  dashboard_overview_subtitle: {
    da: 'Her er en oversigt over dine seneste aktiviteter og vigtige metrics.',
    en: 'Here is an overview of your recent activities and important metrics.'
  },
  last_updated: {
    da: 'Sidst opdateret',
    en: 'Last updated'
  },
  total_cases: {
    da: 'Samlede sager',
    en: 'Total Cases'
  },
  active_and_completed: {
    da: 'Aktive og afsluttede',
    en: 'Active and completed'
  },
  active_sales: {
    da: 'Aktive salg',
    en: 'Active Sales'
  },
  ongoing_sales_cases: {
    da: 'Igangværende salgssager',
    en: 'Ongoing sales cases'
  },
  active_projects: {
    da: 'Aktive projekter',
    en: 'Active Projects'
  },
  projects_in_progress: {
    da: 'Projekter i gang',
    en: 'Projects in progress'
  },
  monthly_revenue: {
    da: 'Månedlig omsætning',
    en: 'Monthly Revenue'
  },
  completion_rate: {
    da: 'Gennemførelsesrate',
    en: 'Completion Rate'
  },
  projects_completed_on_time: {
    da: 'Projekter afsluttet til tiden',
    en: 'Projects completed on time'
  },
  quick_actions: {
    da: 'Hurtige handlinger',
    en: 'Quick Actions'
  },
  create_new_case: {
    da: 'Opret ny sag',
    en: 'Create New Case'
  },
  start_new_sales_or_project: {
    da: 'Start en ny salgssag eller projekt',
    en: 'Start a new sales case or project'
  },
  upload_drawings: {
    da: 'Upload tegninger',
    en: 'Upload Drawings'
  },
  upload_and_process_floor_plans: {
    da: 'Upload og behandl nye floor plans',
    en: 'Upload and process new floor plans'
  },
  generate_report: {
    da: 'Generer rapport',
    en: 'Generate Report'
  },
  create_report_for_period: {
    da: 'Opret rapport for valgte periode',
    en: 'Create report for selected period'
  },
  workspace: {
    da: 'Workspace',
    en: 'Workspace'
  },
  open_floor_plan_editor: {
    da: 'Åbn floor plan editoren',
    en: 'Open floor plan editor'
  },
  recent_activity: {
    da: 'Seneste aktivitet',
    en: 'Recent Activity'
  },
  see_all: {
    da: 'Se alle',
    en: 'See All'
  },
  pending_tasks: {
    da: 'Ventende opgaver',
    en: 'Pending Tasks'
  },
  see_all_tasks: {
    da: 'Se alle opgaver',
    en: 'See all tasks'
  },
  all_systems_running: {
    da: 'Alle systemer kører',
    en: 'All systems running'
  },
  ai_services_and_database_online: {
    da: 'AI-tjenester og database er online',
    en: 'AI services and database are online'
  },
  vs_last_month: {
    da: 'vs. sidste måned',
    en: 'vs. last month'
  }
};

/**
 * Get Danish translation for a given key
 * @param key - Translation key
 * @returns Danish translation or key if not found
 */
export function getDanishTranslation(key: string): string {
  const translation = translations[key];
  return translation?.da || key;
}

/**
 * Get translation for a given key and language
 * @param key - Translation key
 * @param language - Target language (defaults to English)
 * @returns Translation in specified language or key if not found
 */
export function getTranslation(key: string, language: Language = 'en'): string {
  const translation = translations[key];
  if (!translation) {
    return key;
  }
  return translation[language] || key;
}

/**
 * Hook to get translator function for current language
 * For Part 2: Will integrate with React context for language switching
 * Note: This is a client-side hook that must be used in client components
 */
export function useTranslation() {
  // Part 1: Default to Danish for UI
  const currentLanguage: Language = 'da';
  
  const t = (key: string): string => {
    return getTranslation(key, currentLanguage);
  };
  
  return { t, language: currentLanguage };
}