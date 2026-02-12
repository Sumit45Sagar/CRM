function EntityList({ entities, loading, onEdit, onDelete }) {
  if (loading) {
    return <div className="loading">Loading...</div>
  }

  if (!entities || entities.length === 0) {
    return <div className="empty-state">No entities found. Create one to get started!</div>
  }

  return (
    <div className="list-container">
      <table className="entities-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Name</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {entities.map((entity) => (
            <tr key={entity.id}>
              <td>{entity.id}</td>
              <td>{entity.name}</td>
              <td>{entity.email || '-'}</td>
              <td>{entity.phone || '-'}</td>
              <td>
                <button
                  onClick={() => onEdit(entity)}
                  className="btn-edit"
                  title="Edit"
                >
                  ✏️ Edit
                </button>
                <button
                  onClick={() => onDelete(entity.id)}
                  className="btn-delete"
                  title="Delete"
                >
                  🗑️ Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default EntityList
