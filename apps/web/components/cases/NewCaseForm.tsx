'use client';

export function NewCaseForm() {
  return (
    <div className="row">
      <div className="col-md-6">
        <form>
          <div className="mb-3">
            <label htmlFor="caseTitle" className="form-label">Sag Titel</label>
            <input 
              type="text" 
              className="form-control" 
              id="caseTitle" 
              placeholder="Indtast sag titel"
            />
          </div>
          
          <div className="mb-3">
            <label htmlFor="caseDescription" className="form-label">Beskrivelse</label>
            <textarea 
              className="form-control" 
              id="caseDescription" 
              rows={4}
              placeholder="Indtast sag beskrivelse"
            ></textarea>
          </div>
          
          <div className="mb-3">
            <label htmlFor="casePriority" className="form-label">Prioritet</label>
            <select className="form-select" id="casePriority">
              <option value="">Vælg prioritet</option>
              <option value="low">Lav</option>
              <option value="medium">Medium</option>
              <option value="high">Høj</option>
              <option value="urgent">Akut</option>
            </select>
          </div>
          
          <div className="d-flex gap-2">
            <button type="submit" className="btn btn-primary">
              Opret Sag
            </button>
            <button type="button" className="btn btn-secondary">
              Annuller
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}