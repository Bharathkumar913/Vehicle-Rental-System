from flask import Flask, redirect, url_for  # type: ignore[import]
from config import Config
from database.db_connection import init_db

# Blueprints
from routes.auth_routes    import auth_bp
from routes.user_routes    import user_bp
from routes.booking_routes import booking_bp
from routes.admin_routes   import admin_bp

app = Flask(__name__)
app.config.from_object(Config)

# Register blueprints
app.register_blueprint(auth_bp)
app.register_blueprint(user_bp)
app.register_blueprint(booking_bp)
app.register_blueprint(admin_bp)

@app.route('/')
def index():
    return redirect(url_for('auth.login'))

@app.errorhandler(404)
def not_found(e):
    return "<h2>404 – Page Not Found</h2><a href='/'>Go Home</a>", 404

@app.errorhandler(500)
def server_error(e):
    return "<h2>500 – Server Error</h2><a href='/'>Go Home</a>", 500

if __name__ == '__main__':
    init_db()
    app.run(debug=True)
