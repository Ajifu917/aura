#!/bin/bash

echo "🧪 Testing Profile Picture Upload to Pomf2"
echo "==========================================="

# Create a test image (small PNG)
mkdir -p /tmp/test_images
python3 << 'PYTHON'
from PIL import Image, ImageDraw
import os

# Create a test image
img = Image.new('RGB', (100, 100), color='magenta')
draw = ImageDraw.Draw(img)
draw.text((25, 45), "TEST", fill='white')
img.save('/tmp/test_images/test-john.png')
print("✅ Test image created: /tmp/test_images/test-john.png")
PYTHON

# Step 1: Login as john
echo ""
echo "📝 Step 1: Logging in as john..."
response=$(curl -s -c /tmp/cookies.txt -X POST http://localhost:5000/login \
  -d "username=john&password=john123" \
  -H "Content-Type: application/x-www-form-urlencoded")

if curl -s -b /tmp/cookies.txt http://localhost:5000/ | grep -q "john"; then
  echo "✅ Login successful!"
else
  echo "❌ Login failed - trying to find existing john user..."
fi

# Step 2: Get john's profile to verify login
echo ""
echo "📝 Step 2: Checking current profile..."
curl -s -b /tmp/cookies.txt http://localhost:5000/profile/john | grep -o "<title>.*</title>" 

# Step 3: Test profile edit with image upload
echo ""
echo "📝 Step 3: Uploading profile picture to Pomf2..."
response=$(curl -s -b /tmp/cookies.txt -X POST http://localhost:5000/api/profile/edit \
  -F "username=john" \
  -F "bio=AI enthusiast and tech lover ✨" \
  -F "profile_picture=@/tmp/test_images/test-john.png")

echo "Response: $response"

# Parse response
if echo "$response" | grep -q "success"; then
  echo "✅ Profile edit successful!"
  image_url=$(echo "$response" | grep -o '"profile_picture":"[^"]*"' | cut -d'"' -f4)
  echo "📸 Image URL from Pomf2: $image_url"
  
  # Verify image is accessible
  echo ""
  echo "📝 Step 4: Verifying image is accessible from Pomf2..."
  status=$(curl -s -o /dev/null -w "%{http_code}" "$image_url")
  if [ "$status" = "200" ]; then
    echo "✅ Image successfully uploaded to Pomf2 and accessible!"
    echo "🔗 URL: $image_url"
  else
    echo "⚠️ Image URL returned status: $status"
  fi
else
  echo "❌ Profile edit failed"
  echo "Full response: $response"
fi

# Check temp files cleanup
echo ""
echo "📝 Step 5: Verifying temp files are cleaned up..."
temp_files=$(ls -la /home/runner/workspace/temp/ 2>/dev/null | wc -l)
if [ $temp_files -le 3 ]; then
  echo "✅ Temp files cleaned up successfully (no accumulation)"
else
  echo "⚠️ Temp files count: $temp_files"
fi

echo ""
echo "✅ Test Complete!"
