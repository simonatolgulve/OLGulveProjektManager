import { Release, Feature, FeatureStatusHistory } from '@prisma/client';

interface ReleaseWithFeatures extends Release {
  features: {
    feature: Feature & {
      statusHistory: FeatureStatusHistory[];
    };
  }[];
}

export async function generateChangelog(release: ReleaseWithFeatures): Promise<string> {
  const changelog = [];
  
  // Header
  changelog.push(`# Release ${release.version} - ${release.title}`);
  changelog.push('');
  
  if (release.description) {
    changelog.push(release.description);
    changelog.push('');
  }
  
  changelog.push(`**Release Date:** ${release.actualDate ? release.actualDate.toISOString().split('T')[0] : 'TBD'}`);
  changelog.push(`**Release Type:** ${release.releaseType}`);
  changelog.push('');
  
  // Group features by category
  const featuresByCategory: Record<string, any[]> = {};
  
  release.features.forEach(({ feature }) => {
    if (!featuresByCategory[feature.category]) {
      featuresByCategory[feature.category] = [];
    }
    featuresByCategory[feature.category].push(feature);
  });
  
  // Sort categories
  const categories = Object.keys(featuresByCategory).sort();
  
  // Generate sections for each category
  for (const category of categories) {
    changelog.push(`## ${category}`);
    changelog.push('');
    
    const features = featuresByCategory[category];
    
    // Group by status for better organization
    const newFeatures = features.filter(f => isNewFeature(f));
    const improvements = features.filter(f => isImprovement(f));
    const bugFixes = features.filter(f => isBugFix(f));
    const deprecations = features.filter(f => f.status === 'DEPRECATED');
    
    if (newFeatures.length > 0) {
      changelog.push('### ✨ New Features');
      newFeatures.forEach(feature => {
        changelog.push(`- **${feature.name}** - ${feature.description || 'No description provided'}`);
      });
      changelog.push('');
    }
    
    if (improvements.length > 0) {
      changelog.push('### 🔧 Improvements');
      improvements.forEach(feature => {
        changelog.push(`- **${feature.name}** - ${feature.description || 'Enhanced functionality'}`);
      });
      changelog.push('');
    }
    
    if (bugFixes.length > 0) {
      changelog.push('### 🐛 Bug Fixes');
      bugFixes.forEach(feature => {
        changelog.push(`- **${feature.name}** - ${feature.description || 'Fixed issue'}`);
      });
      changelog.push('');
    }
    
    if (deprecations.length > 0) {
      changelog.push('### ⚠️ Deprecations');
      deprecations.forEach(feature => {
        changelog.push(`- **${feature.name}** - ${feature.description || 'Deprecated feature'}`);
      });
      changelog.push('');
    }
  }
  
  // Technical details
  if (release.features.length > 0) {
    changelog.push('## Technical Details');
    changelog.push('');
    changelog.push('### Feature Details');
    changelog.push('');
    
    release.features.forEach(({ feature }) => {
      changelog.push(`#### ${feature.name} (${feature.key})`);
      changelog.push(`- **Status:** ${feature.status}`);
      changelog.push(`- **Version:** ${feature.version}`);
      if (feature.description) {
        changelog.push(`- **Description:** ${feature.description}`);
      }
      
      // Add status history
      if (feature.statusHistory.length > 0) {
        const recentHistory = feature.statusHistory.slice(0, 3);
        changelog.push('- **Recent Changes:**');
        recentHistory.forEach(history => {
          const date = history.createdAt.toISOString().split('T')[0];
          changelog.push(`  - ${date}: ${history.fromStatus || 'Initial'} → ${history.toStatus}${history.reason ? ` (${history.reason})` : ''}`);
        });
      }
      changelog.push('');
    });
  }
  
  // Migration notes
  const breakingChanges = release.features.filter(({ feature }) => 
    feature.metadata && (feature.metadata as any).breaking === true
  );
  
  if (breakingChanges.length > 0) {
    changelog.push('## ⚠️ Breaking Changes & Migration Guide');
    changelog.push('');
    changelog.push('**Important:** This release contains breaking changes. Please review the following before upgrading:');
    changelog.push('');
    
    breakingChanges.forEach(({ feature }) => {
      changelog.push(`### ${feature.name}`);
      const metadata = feature.metadata as any;
      if (metadata?.migration) {
        changelog.push(metadata.migration);
      } else {
        changelog.push('Please review the changes to this feature and update your implementation accordingly.');
      }
      changelog.push('');
    });
  }
  
  // Installation/upgrade instructions
  changelog.push('## Installation & Upgrade');
  changelog.push('');
  changelog.push('### Docker');
  changelog.push('```bash');
  changelog.push(`docker pull your-registry/olgulve:${release.version}`);
  changelog.push('```');
  changelog.push('');
  changelog.push('### Database Migrations');
  changelog.push('```bash');
  changelog.push('npx prisma migrate deploy');
  changelog.push('```');
  changelog.push('');
  
  // Contributors and acknowledgments
  changelog.push('## Contributors');
  changelog.push('');
  changelog.push('Thank you to all contributors who made this release possible!');
  changelog.push('');
  
  // Footer
  changelog.push('---');
  changelog.push('');
  changelog.push(`Generated automatically on ${new Date().toISOString().split('T')[0]}`);
  
  return changelog.join('\n');
}

function isNewFeature(feature: Feature): boolean {
  // Consider a feature "new" if it contains keywords or metadata indicating it's new
  const name = feature.name.toLowerCase();
  const description = (feature.description || '').toLowerCase();
  
  return name.includes('add') || 
         name.includes('new') || 
         name.includes('introduce') ||
         description.includes('new feature') ||
         description.includes('added') ||
         (feature.metadata as any)?.type === 'feature';
}

function isImprovement(feature: Feature): boolean {
  const name = feature.name.toLowerCase();
  const description = (feature.description || '').toLowerCase();
  
  return name.includes('improve') || 
         name.includes('enhance') || 
         name.includes('optimize') ||
         name.includes('update') ||
         description.includes('improvement') ||
         description.includes('enhanced') ||
         description.includes('optimized') ||
         (feature.metadata as any)?.type === 'improvement';
}

function isBugFix(feature: Feature): boolean {
  const name = feature.name.toLowerCase();
  const description = (feature.description || '').toLowerCase();
  
  return name.includes('fix') || 
         name.includes('bug') || 
         name.includes('resolve') ||
         name.includes('correct') ||
         description.includes('fixed') ||
         description.includes('bug fix') ||
         description.includes('resolved') ||
         (feature.metadata as any)?.type === 'bugfix';
}

export function generateReleaseNotes(features: Feature[]): string {
  const notes = [];
  
  notes.push('## What\'s New');
  notes.push('');
  
  const newFeatures = features.filter(isNewFeature);
  const improvements = features.filter(isImprovement);
  const bugFixes = features.filter(isBugFix);
  
  if (newFeatures.length > 0) {
    notes.push('### New Features');
    newFeatures.forEach(feature => {
      notes.push(`- ${feature.name}`);
    });
    notes.push('');
  }
  
  if (improvements.length > 0) {
    notes.push('### Improvements');
    improvements.forEach(feature => {
      notes.push(`- ${feature.name}`);
    });
    notes.push('');
  }
  
  if (bugFixes.length > 0) {
    notes.push('### Bug Fixes');
    bugFixes.forEach(feature => {
      notes.push(`- ${feature.name}`);
    });
    notes.push('');
  }
  
  return notes.join('\n');
}

export function generateFeatureSummary(feature: Feature): string {
  const summary = [];
  
  summary.push(`# ${feature.name}`);
  summary.push('');
  
  if (feature.description) {
    summary.push(feature.description);
    summary.push('');
  }
  
  summary.push(`**Status:** ${feature.status}`);
  summary.push(`**Category:** ${feature.category}`);
  summary.push(`**Version:** ${feature.version}`);
  summary.push(`**Key:** \`${feature.key}\``);
  summary.push('');
  
  if (feature.metadata) {
    const metadata = feature.metadata as any;
    if (metadata.breaking) {
      summary.push('⚠️ **Breaking Change**');
      summary.push('');
    }
    
    if (metadata.migration) {
      summary.push('## Migration Guide');
      summary.push(metadata.migration);
      summary.push('');
    }
  }
  
  return summary.join('\n');
}