#!/usr/bin/env node

/**
 * Test script to verify the AI floor plan processing pipeline
 * This script uploads a test image and monitors its processing
 */

const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const http = require('http');

const API_BASE = 'http://localhost:3001';

// Create a simple floor plan test image
async function createTestFloorPlanImage() {
    const { createCanvas } = require('canvas');
    
    const canvas = createCanvas(800, 600);
    const ctx = canvas.getContext('2d');
    
    // White background
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 800, 600);
    
    // Draw some room outlines (black lines)
    ctx.strokeStyle = 'black';
    ctx.lineWidth = 3;
    
    // Room 1 - Living Room
    ctx.beginPath();
    ctx.rect(50, 50, 300, 250);
    ctx.stroke();
    
    // Room 2 - Bedroom
    ctx.beginPath();
    ctx.rect(350, 50, 200, 250);
    ctx.stroke();
    
    // Room 3 - Kitchen
    ctx.beginPath();
    ctx.rect(550, 50, 200, 250);
    ctx.stroke();
    
    // Room 4 - Bathroom
    ctx.beginPath();
    ctx.rect(50, 300, 150, 150);
    ctx.stroke();
    
    // Room 5 - Hallway
    ctx.beginPath();
    ctx.rect(200, 300, 350, 100);
    ctx.stroke();
    
    // Room 6 - Storage
    ctx.beginPath();
    ctx.rect(550, 300, 200, 150);
    ctx.stroke();
    
    // Add some doors (gaps in walls)
    ctx.clearRect(300, 50, 50, 10); // Door between living room and bedroom
    ctx.clearRect(500, 50, 50, 10); // Door between bedroom and kitchen
    ctx.clearRect(150, 290, 10, 30); // Door to bathroom
    ctx.clearRect(350, 290, 10, 30); // Door to hallway
    
    // Add room labels
    ctx.fillStyle = 'black';
    ctx.font = '16px Arial';
    ctx.fillText('Living Room', 150, 175);
    ctx.fillText('Bedroom', 420, 175);
    ctx.fillText('Kitchen', 620, 175);
    ctx.fillText('Bathroom', 90, 375);
    ctx.fillText('Hallway', 350, 350);
    ctx.fillText('Storage', 620, 375);
    
    // Convert to buffer
    const buffer = canvas.toBuffer('image/png');
    const testImagePath = path.join(__dirname, 'test-floor-plan.png');
    fs.writeFileSync(testImagePath, buffer);
    
    console.log('✅ Created test floor plan image:', testImagePath);
    return testImagePath;
}

// Upload the test image
async function uploadDocument(imagePath, projectId) {
    const form = new FormData();
    form.append('file', fs.createReadStream(imagePath));
    form.append('projectId', projectId);
    
    return new Promise((resolve, reject) => {
        const options = {
            method: 'POST',
            headers: form.getHeaders()
        };
        
        const req = http.request(`${API_BASE}/api/documents/upload`, options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    resolve(JSON.parse(data));
                } else {
                    reject(new Error(`Upload failed: ${res.statusCode} - ${data}`));
                }
            });
        });
        
        req.on('error', reject);
        form.pipe(req);
    });
}

// Check document processing status
async function checkProcessingStatus(documentId) {
    return new Promise((resolve, reject) => {
        http.get(`${API_BASE}/api/documents/${documentId}/ai-results`, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    resolve(JSON.parse(data));
                } else {
                    reject(new Error(`Status check failed: ${res.statusCode} - ${data}`));
                }
            });
        }).on('error', reject);
    });
}

// Monitor processing progress
async function monitorProcessing(documentId, maxWaitTime = 60000) {
    const startTime = Date.now();
    const checkInterval = 2000; // Check every 2 seconds
    
    console.log(`\n📊 Monitoring AI processing for document ${documentId}...`);
    
    while (Date.now() - startTime < maxWaitTime) {
        try {
            const result = await checkProcessingStatus(documentId);
            
            console.log(`Status: ${result.status || 'PROCESSING'}`);
            
            if (result.metadata?.aiProcessing) {
                const stages = Object.keys(result.metadata.aiProcessing);
                console.log(`Completed stages: ${stages.join(', ')}`);
                
                if (result.metadata.aiProcessing.complete) {
                    console.log('\n✅ AI processing complete!');
                    
                    // Show detected rooms
                    if (result.rooms && result.rooms.length > 0) {
                        console.log(`\n🏠 Detected ${result.rooms.length} rooms:`);
                        result.rooms.forEach(room => {
                            console.log(`  - ${room.type}: ${room.area_m2}m² (confidence: ${room.confidence}%)`);
                        });
                    }
                    
                    // Show detected objects
                    if (result.objects && result.objects.length > 0) {
                        console.log(`\n🔍 Detected ${result.objects.length} objects:`);
                        result.objects.forEach(obj => {
                            console.log(`  - ${obj.type}: confidence ${obj.confidence}%`);
                        });
                    }
                    
                    return result;
                }
            }
            
            await new Promise(resolve => setTimeout(resolve, checkInterval));
            
        } catch (error) {
            console.log(`Waiting for processing... (${Math.round((Date.now() - startTime) / 1000)}s)`);
            await new Promise(resolve => setTimeout(resolve, checkInterval));
        }
    }
    
    throw new Error('Processing timeout - AI pipeline may need debugging');
}

// Main test function
async function testFloorPlanAIPipeline() {
    console.log('🚀 Testing Floor Plan AI Processing Pipeline\n');
    
    try {
        // Step 1: Create test image
        console.log('Step 1: Creating test floor plan image...');
        const imagePath = await createTestFloorPlanImage();
        
        // Step 2: Create a test project (using a fixed ID for testing)
        const testProjectId = 'cltest123456789012345678'; // Valid CUID format
        console.log(`\nStep 2: Using test project ID: ${testProjectId}`);
        
        // Step 3: Upload the document
        console.log('\nStep 3: Uploading document...');
        const uploadResult = await uploadDocument(imagePath, testProjectId);
        console.log('✅ Document uploaded:', uploadResult.id);
        
        // Step 4: Monitor AI processing
        console.log('\nStep 4: Monitoring AI processing...');
        const processingResult = await monitorProcessing(uploadResult.id);
        
        // Step 5: Test floor plan editor endpoint
        console.log('\nStep 5: Testing floor plan editor API endpoint...');
        const editorData = await new Promise((resolve, reject) => {
            http.get(`${API_BASE}/api/floor-plans/${uploadResult.id}`, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    if (res.statusCode === 200) {
                        resolve(JSON.parse(data));
                    } else {
                        // Try documents endpoint as fallback
                        http.get(`${API_BASE}/api/documents/${uploadResult.id}/processed`, (res2) => {
                            let data2 = '';
                            res2.on('data', chunk => data2 += chunk);
                            res2.on('end', () => {
                                if (res2.statusCode === 200) {
                                    resolve(JSON.parse(data2));
                                } else {
                                    reject(new Error(`Failed to get floor plan data: ${res2.statusCode}`));
                                }
                            });
                        }).on('error', reject);
                    }
                });
            }).on('error', reject);
        });
        
        console.log('✅ Floor plan data retrieved successfully');
        console.log(`  - Rooms: ${editorData.rooms?.length || 0}`);
        console.log(`  - Objects: ${editorData.objects?.length || 0}`);
        
        // Summary
        console.log('\n' + '='.repeat(50));
        console.log('🎉 AI PIPELINE TEST COMPLETED SUCCESSFULLY!');
        console.log('='.repeat(50));
        console.log('\nSummary:');
        console.log(`  Document ID: ${uploadResult.id}`);
        console.log(`  Processing Status: ${processingResult.status}`);
        console.log(`  Rooms Detected: ${processingResult.rooms?.length || 0}`);
        console.log(`  Objects Detected: ${processingResult.objects?.length || 0}`);
        console.log(`  Low Confidence Items: ${processingResult.lowConfidenceItems?.length || 0}`);
        
        console.log('\n✨ The floor plan editor can now be tested at:');
        console.log(`   http://localhost:3000/dashboard/projects/${testProjectId}/floor-plan`);
        console.log(`   Document ID: ${uploadResult.id}`);
        
        // Clean up test image
        fs.unlinkSync(imagePath);
        
    } catch (error) {
        console.error('\n❌ Test failed:', error.message);
        console.error(error.stack);
        process.exit(1);
    }
}

// Check if canvas package is installed
try {
    require('canvas');
} catch (error) {
    console.log('Installing required packages...');
    const { execSync } = require('child_process');
    execSync('npm install canvas form-data', { stdio: 'inherit' });
}

// Run the test
testFloorPlanAIPipeline().catch(console.error);