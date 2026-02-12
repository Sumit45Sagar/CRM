# CRM Frontend Application

A React-based frontend for the BLUETHINK CRM Platform with Keycloak authentication and entity management.

## Features

- **Authentication**: Keycloak integration for secure login
- **Entity Management**: Create, Read, Update, Delete (CRUD) operations
- **Multiple Entity Types**: Users, Accounts, Contacts, Deals
- **Responsive Design**: Mobile-friendly interface
- **Real-time Sync**: Instant updates after operations

## Project Structure

```
src/
├── components/
│   ├── EntityForm.jsx       # Form for creating/editing entities
│   └── EntityList.jsx       # Table displaying entities
├── services/
│   ├── auth.service.js      # Authentication service
│   └── entity.service.js    # API communication
├── App.jsx                  # Main app component
├── App.css                  # Styling
└── main.jsx                 # Entry point
```

## Installation

1. Navigate to the client folder:
```bash
cd client/CLUETHINK-CRM
```

2. Install dependencies:
```bash
npm install
```

## Development

Start the development server:
```bash
npm run dev
```

The app will be available at `http://localhost:5173`

## Configuration

### Keycloak Setup (Required for Production)

Update `src/services/auth.service.js` with your Keycloak configuration:

```javascript
const keycloakConfig = {
  url: 'http://localhost:8080',
  realm: 'crm-platform',
  clientId: 'crm-web'
};
```

### API Configuration

The API base URL is set in `src/services/entity.service.js`:

```javascript
const API_BASE_URL = 'http://localhost:3000/api'
```

Update this if your server runs on a different URL.

## Usage

### Login
1. Click "Login with Keycloak"
2. Enter your Keycloak credentials
3. You'll be redirected to the dashboard

### Entity Management

**List Entities**
- Select entity type from sidebar (Users, Accounts, Contacts, Deals)
- View all entities in table format

**Create Entity**
- Click "+ New [Type]" button
- Fill in the form fields
- Click "Save"

**Edit Entity**
- Click "✏️ Edit" button on the entity row
- Modify the fields
- Click "Save"

**Delete Entity**
- Click "🗑️ Delete" button on the entity row
- Confirm the deletion

## API Endpoints

The frontend communicates with the following endpoints:

```
GET    /api/entities/{entityName}              - List all entities
POST   /api/entities/{entityName}              - Create entity
GET    /api/entities/{entityName}/{id}         - Get single entity
PATCH  /api/entities/{entityName}/{id}         - Update entity
DELETE /api/entities/{entityName}/{id}         - Delete entity
```

All endpoints require `Authorization: Bearer {token}` header.

## Authentication Flow

1. User clicks login
2. Redirected to Keycloak login page
3. User enters credentials
4. Token is stored in localStorage
5. Token is included in all API requests via Authorization header

## Error Handling

The app displays error messages for:
- Authentication failures
- API errors
- Network issues
- Validation errors

## Building for Production

```bash
npm run build
```

Output will be in the `dist` folder.

## Environment Variables

Create a `.env` file in the root directory:

```
VITE_API_BASE_URL=http://localhost:3000/api
VITE_KEYCLOAK_URL=http://localhost:8080
VITE_KEYCLOAK_REALM=crm-platform
VITE_KEYCLOAK_CLIENT_ID=crm-web
```

## Troubleshooting

### CORS Errors
- Ensure the backend server has CORS enabled
- Check `CORS_ORIGIN` environment variable on server

### Authentication Issues
- Verify Keycloak server is running
- Check Keycloak configuration in auth.service.js
- Clear localStorage and try again

### API Errors
- Ensure backend server is running on port 3000
- Check network tab in browser DevTools
- Verify token is valid

## Support

For issues or questions, contact the development team.
