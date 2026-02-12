import { useState, useEffect } from 'react'
import './App.css'
import AuthService from './services/auth.service'
import EntityService from './services/entity.service'
import EntityForm from './components/EntityForm'
import EntityList from './components/EntityList'

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [user, setUser] = useState(null)
  const [entities, setEntities] = useState([])
  const [entityName, setEntityName] = useState('users')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [selectedEntity, setSelectedEntity] = useState(null)

  // Initialize auth
  useEffect(() => {
    initializeAuth()
  }, [])

  const initializeAuth = async () => {
    try {
      const authenticated = await AuthService.init()
      if (authenticated) {
        setIsAuthenticated(true)
        const profile = await AuthService.getProfile()
        setUser(profile)
        // Load entities after auth
        loadEntities()
      }
    } catch (err) {
      setError('Failed to initialize authentication: ' + err.message)
    }
  }

  const handleLogin = async () => {
    try {
      await AuthService.login()
      initializeAuth()
    } catch (err) {
      setError('Login failed: ' + err.message)
    }
  }

  const handleLogout = async () => {
    try {
      await AuthService.logout()
      setIsAuthenticated(false)
      setUser(null)
      setEntities([])
    } catch (err) {
      setError('Logout failed: ' + err.message)
    }
  }

  const loadEntities = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await EntityService.list(entityName)
      setEntities(data)
    } catch (err) {
      setError('Failed to load entities: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleCreateEntity = async (formData) => {
    setLoading(true)
    setError(null)
    try {
      await EntityService.create(entityName, formData)
      await loadEntities()
      setShowForm(false)
    } catch (err) {
      setError('Failed to create entity: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleUpdateEntity = async (id, formData) => {
    setLoading(true)
    setError(null)
    try {
      await EntityService.update(entityName, id, formData)
      await loadEntities()
      setSelectedEntity(null)
      setShowForm(false)
    } catch (err) {
      setError('Failed to update entity: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteEntity = async (id) => {
    if (confirm('Are you sure you want to delete this entity?')) {
      setLoading(true)
      setError(null)
      try {
        await EntityService.delete(entityName, id)
        await loadEntities()
      } catch (err) {
        setError('Failed to delete entity: ' + err.message)
      } finally {
        setLoading(false)
      }
    }
  }

  const handleSelectEntity = (entity) => {
    setSelectedEntity(entity)
    setShowForm(true)
  }

  const handleChangeEntityType = (newEntityName) => {
    setEntityName(newEntityName)
    setSelectedEntity(null)
    setShowForm(false)
  }

  if (!isAuthenticated) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <h1>CRM Platform</h1>
          <p>Please login to continue</p>
          <button onClick={handleLogin} className="btn-primary">
            Login with Keycloak
          </button>
          {error && <div className="error-message">{error}</div>}
        </div>
      </div>
    )
  }

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-content">
          <h1>CRM Platform</h1>
          <div className="user-info">
            <span>Welcome, {user?.name}</span>
            <button onClick={handleLogout} className="btn-logout">
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">
        <div className="sidebar">
          <h3>Entity Types</h3>
          <div className="entity-types">
            {['users', 'accounts', 'contacts', 'deals'].map((type) => (
              <button
                key={type}
                className={`entity-btn ${entityName === type ? 'active' : ''}`}
                onClick={() => handleChangeEntityType(type)}
              >
                {type.charAt(0).toUpperCase() + type.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="content">
          <div className="content-header">
            <h2>{entityName.charAt(0).toUpperCase() + entityName.slice(1)}</h2>
            <button
              onClick={() => {
                setSelectedEntity(null)
                setShowForm(true)
              }}
              className="btn-primary"
            >
              + New {entityName.slice(0, -1)}
            </button>
          </div>

          {error && <div className="error-message">{error}</div>}

          {showForm && (
            <EntityForm
              entityName={entityName}
              entity={selectedEntity}
              onSubmit={selectedEntity ? handleUpdateEntity : handleCreateEntity}
              onCancel={() => {
                setShowForm(false)
                setSelectedEntity(null)
              }}
              loading={loading}
            />
          )}

          {!showForm && (
            <EntityList
              entities={entities}
              loading={loading}
              onEdit={handleSelectEntity}
              onDelete={handleDeleteEntity}
            />
          )}
        </div>
      </main>
    </div>
  )
}

export default App
