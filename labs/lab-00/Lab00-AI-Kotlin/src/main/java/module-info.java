module ca.senecacollege.lab00 {
    requires javafx.controls;
    requires javafx.fxml;
    requires kotlin.stdlib;


    opens ca.senecacollege.lab00 to javafx.fxml;
    exports ca.senecacollege.lab00;
}